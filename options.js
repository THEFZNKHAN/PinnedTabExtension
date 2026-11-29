import {
  COLORS, capturePinnedUrls, createPreset, loadState, saveMatchByOrigin, updatePresets,
} from './lib/core.js';
import { h } from './lib/dom.js';

const $ = (id) => document.getElementById(id);
const container = $('presets');
const matchToggle = $('match-by-origin');

function showError(text) {
  $('error').textContent = text;
  $('error').hidden = !text;
}

// Apply a change to one preset (by id) and save. Rendering happens via storage.onChanged.
async function edit(id, mutate) {
  showError('');
  try {
    await updatePresets((presets) => {
      const preset = presets.find((p) => p.id === id);
      if (preset) mutate(preset, presets);
    });
  } catch (err) {
    showError(err.message); // e.g. chrome.storage.sync per-item quota exceeded
  }
}

function normalizeUrl(input) {
  const text = input.trim();
  if (!text) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    return new URL(withScheme).href;
  } catch {
    return null;
  }
}

// ---- Rendering -------------------------------------------------------------

function renderMatchSetting(matchByOrigin) {
  matchToggle.checked = matchByOrigin;
  $('match-label').textContent = matchByOrigin ? 'Match by domain/origin' : 'Exact URL match';
  $('match-desc').textContent = matchByOrigin
    ? 'Any tab on the same site counts, so navigating inside Gmail or GitHub still matches.'
    : 'A tab only counts if its URL is exactly the saved one.';
}

function renderPreset(preset) {
  const { id } = preset;

  const addInput = h('input', {
    type: 'text',
    placeholder: 'Add a URL, e.g. github.com',
    dataset: { focus: `add-${id}` },
    onkeydown: (e) => { if (e.key === 'Enter') addUrl(); },
  });

  function addUrl() {
    const url = normalizeUrl(addInput.value);
    if (!url) {
      showError(`“${addInput.value}” is not a valid URL.`);
      return;
    }
    edit(id, (p) => p.urls.push(url));
  }

  const move = (i, delta) => edit(id, (p) => {
    const j = i + delta;
    [p.urls[i], p.urls[j]] = [p.urls[j], p.urls[i]];
  });

  return h('section', { class: 'card' },
    h('div', { class: 'preset-head' },
      h('span', { class: 'dot', style: `background:${preset.color}` }),
      h('input', {
        type: 'text',
        class: 'name',
        value: preset.name,
        'aria-label': 'Preset name',
        dataset: { focus: `name-${id}` },
        onchange: (e) => edit(id, (p) => { p.name = e.target.value.trim() || 'Untitled'; }),
        onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
      }),
      h('button', {
        class: preset.isDefault ? 'default-btn on' : 'default-btn',
        title: 'The default preset is toggled by the keyboard shortcut',
        onclick: () => edit(id, (_p, all) => all.forEach((p) => { p.isDefault = p.id === id; })),
      }, preset.isDefault ? '★ Default' : '☆ Make default'),
      h('button', {
        class: 'delete-btn',
        onclick: () => {
          if (!confirm(`Delete preset “${preset.name}”?`)) return;
          edit(id, (p, all) => {
            all.splice(all.indexOf(p), 1);
            if (p.isDefault && all.length) all[0].isDefault = true;
          });
        },
      }, 'Delete'),
    ),

    h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Accent color' },
      COLORS.map((color) => h('button', {
        class: color === preset.color ? 'swatch selected' : 'swatch',
        style: `background:${color}`,
        role: 'radio',
        'aria-checked': String(color === preset.color),
        'aria-label': color,
        onclick: () => edit(id, (p) => { p.color = color; }),
      })),
    ),

    h('ol', { class: 'urls' },
      preset.urls.map((url, i) => h('li', {},
        h('span', { class: 'idx' }, String(i + 1)),
        h('span', { class: 'url', title: url }, url),
        h('button', { class: 'ghost', title: 'Move up', disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
        h('button', { class: 'ghost', title: 'Move down', disabled: i === preset.urls.length - 1, onclick: () => move(i, 1) }, '↓'),
        h('button', { class: 'ghost', title: 'Remove', onclick: () => edit(id, (p) => p.urls.splice(i, 1)) }, '✕'),
      )),
    ),

    h('div', { class: 'add-row' },
      addInput,
      h('button', { onclick: addUrl }, 'Add'),
      h('button', {
        title: 'Add all pinned tabs from this window (skips URLs already in the preset)',
        onclick: async () => {
          const urls = await capturePinnedUrls(chrome.windows.WINDOW_ID_CURRENT);
          if (urls.length === 0) {
            showError('There are no pinned tabs in this window.');
            return;
          }
          edit(id, (p) => p.urls.push(...urls.filter((u) => !p.urls.includes(u))));
        },
      }, 'Capture Currently Pinned Tabs'),
    ),
  );
}

async function render() {
  const { presets, matchByOrigin } = await loadState();
  renderMatchSetting(matchByOrigin);

  // Re-rendering replaces the inputs, so restore focus to the equivalent one.
  const focusKey = document.activeElement?.dataset?.focus;
  container.replaceChildren(...presets.map(renderPreset));
  $('no-presets').hidden = presets.length > 0;
  if (focusKey) document.querySelector(`[data-focus="${focusKey}"]`)?.focus();
}

// ---- Wiring ----------------------------------------------------------------

matchToggle.addEventListener('change', () => saveMatchByOrigin(matchToggle.checked));

$('new-preset').addEventListener('click', async () => {
  showError('');
  const { id } = await updatePresets((presets) => createPreset(presets, `Preset ${presets.length + 1}`));
  await render();
  const input = document.querySelector(`[data-focus="name-${id}"]`);
  input?.focus();
  input?.select();
});

$('shortcuts-link').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

const [command] = (await chrome.commands.getAll()).filter((c) => c.name === 'toggle-default');
$('shortcut').replaceChildren(command?.shortcut ? h('kbd', {}, command.shortcut) : 'not set');

chrome.storage.onChanged.addListener((_changes, area) => { if (area === 'sync') render(); });
render();
