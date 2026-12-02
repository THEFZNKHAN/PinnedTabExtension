import {
  COLORS, capturePinnedUrls, createPreset, loadState, saveMatchByOrigin, siteInitial, updatePresets,
} from './lib/core.js';
import { fillIcons, h, icon } from './lib/dom.js';

const $ = (id) => document.getElementById(id);
const container = $('presets');
const matchToggle = $('match-by-origin');
const openPalettes = new Set(); // preset ids whose colour picker is open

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

// "https://www.github.com/me/blog" → ["github.com", "/me/blog"]
function splitUrl(url) {
  try {
    const u = new URL(url);
    const host = u.protocol.startsWith('http') ? u.hostname.replace(/^www\./, '') : `${u.protocol}//${u.host}`;
    const rest = u.pathname + u.search + u.hash;
    return [host, rest === '/' ? '' : rest];
  } catch {
    return [url, ''];
  }
}

// ---- Rendering -------------------------------------------------------------

function renderMatchSetting(matchByOrigin) {
  matchToggle.checked = matchByOrigin;
  $('match-label').textContent = matchByOrigin ? 'Match by domain/origin' : 'Exact URL match';
  $('match-desc').textContent = matchByOrigin
    ? 'Any tab on the same site counts, so moving around inside Gmail or GitHub still matches'
    : 'A tab counts only when its URL is exactly the saved one';
}

function renderPreset(preset) {
  const { id } = preset;
  const paletteOpen = openPalettes.has(id);

  const addInput = h('input', {
    type: 'text',
    placeholder: 'Add URL',
    'aria-label': 'Add URL',
    dataset: { focus: `add-${id}` },
    onkeydown: (e) => { if (e.key === 'Enter') addUrl(); },
  });

  function addUrl() {
    const url = normalizeUrl(addInput.value);
    if (!url) {
      showError(`“${addInput.value}” is not a valid URL`);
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
      h('button', {
        class: 'ghost icon',
        title: 'Change colour',
        'aria-label': 'Change colour',
        'aria-expanded': String(paletteOpen),
        onclick: () => {
          if (paletteOpen) openPalettes.delete(id); else openPalettes.add(id);
          render();
        },
      }, h('span', { class: 'dot', style: `background:${preset.color}` })),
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
        class: preset.isDefault ? 'ghost default-btn on' : 'ghost default-btn',
        title: 'The default preset is toggled by the keyboard shortcut',
        'aria-pressed': String(preset.isDefault),
        onclick: () => edit(id, (_p, all) => all.forEach((p) => { p.isDefault = p.id === id; })),
      }, icon('star', 14), preset.isDefault ? 'Default' : 'Make default'),
      h('button', {
        class: 'ghost icon delete-btn',
        title: 'Delete preset',
        'aria-label': 'Delete preset',
        onclick: () => {
          if (!confirm(`Delete preset “${preset.name}”?`)) return;
          openPalettes.delete(id);
          edit(id, (p, all) => {
            all.splice(all.indexOf(p), 1);
            if (p.isDefault && all.length) all[0].isDefault = true;
          });
        },
      }, icon('trash')),
    ),

    paletteOpen && h('div', { class: 'palette', role: 'radiogroup', 'aria-label': 'Accent colour' },
      COLORS.map((color) => h('button', {
        class: color === preset.color ? 'swatch selected' : 'swatch',
        style: `background:${color}`,
        role: 'radio',
        'aria-checked': String(color === preset.color),
        'aria-label': color,
        onclick: () => {
          openPalettes.delete(id);
          edit(id, (p) => { p.color = color; });
        },
      })),
    ),

    h('ol', { class: 'urls' },
      preset.urls.map((url, i) => {
        const [host, path] = splitUrl(url);
        return h('li', {},
          h('span', { class: 'tab' }, siteInitial(url)),
          h('span', { class: 'addr', title: url }, host, h('span', { class: 'path' }, path)),
          h('span', { class: 'row-actions' },
            h('button', { class: 'ghost icon', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(i, -1) }, icon('up')),
            h('button', { class: 'ghost icon', title: 'Move down', 'aria-label': 'Move down', disabled: i === preset.urls.length - 1, onclick: () => move(i, 1) }, icon('down')),
            h('button', { class: 'ghost icon', title: 'Remove', 'aria-label': 'Remove', onclick: () => edit(id, (p) => p.urls.splice(i, 1)) }, icon('x')),
          ),
        );
      }),
    ),

    h('div', { class: 'add-row' },
      addInput,
      h('button', { onclick: addUrl }, 'Add'),
      h('button', {
        title: 'Add all pinned tabs from this window (skips URLs already in the preset)',
        onclick: async () => {
          const urls = await capturePinnedUrls(chrome.windows.WINDOW_ID_CURRENT);
          if (urls.length === 0) {
            showError('There are no pinned tabs in this window');
            return;
          }
          edit(id, (p) => p.urls.push(...urls.filter((u) => !p.urls.includes(u))));
        },
      }, icon('pin'), 'Capture currently pinned tabs'),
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

fillIcons();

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

const commands = Object.fromEntries((await chrome.commands.getAll()).map((c) => [c.name, c]));
const pinCommand = commands['pin-current-tab'];
const toggleCommand = commands['toggle-default'];
$('pin-shortcut').replaceChildren(...(pinCommand?.shortcut
  ? [h('kbd', {}, pinCommand.shortcut), 'pins or unpins the current tab']
  : ['No shortcut set to pin or unpin the current tab']));
$('shortcut').replaceChildren(...(toggleCommand?.shortcut
  ? [h('kbd', {}, toggleCommand.shortcut), 'toggles your default preset']
  : ['No shortcut set for the default preset']));

chrome.storage.onChanged.addListener((_changes, area) => { if (area === 'sync') render(); });
render();
