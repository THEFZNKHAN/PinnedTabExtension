import { capturePinnedUrls, createPreset, isActive, loadState, updatePresets } from './lib/core.js';
import { h } from './lib/dom.js';

const $ = (id) => document.getElementById(id);
const list = $('list');
const form = $('capture-form');
const nameInput = $('capture-name');

const windowId = (await chrome.windows.getCurrent()).id;

function showMessage(text, isError = false) {
  const el = $('message');
  el.textContent = text;
  el.className = isError ? 'message error' : 'message muted';
  el.hidden = !text;
}

async function render() {
  const [{ presets, matchByOrigin }, tabs] = await Promise.all([loadState(), chrome.tabs.query({ windowId })]);

  list.replaceChildren(
    ...presets.map((preset) => {
      const active = isActive(preset, tabs, matchByOrigin);
      const n = preset.urls.length;
      return h('li', {},
        h('button', {
          class: active ? 'row active' : 'row',
          title: n ? (active ? 'Close these pinned tabs' : 'Open as pinned tabs') : 'This preset has no URLs yet',
          disabled: n === 0,
          onclick: (e) => toggle(preset.id, e.currentTarget),
        },
          h('span', { class: 'dot', style: `background:${preset.color}` }),
          h('span', { class: 'name' }, preset.name, preset.isDefault && h('span', { class: 'star', title: 'Default (keyboard shortcut)' }, '★')),
          h('span', { class: 'count' }, `${n} tab${n === 1 ? '' : 's'}`),
          h('span', { class: 'status' }, active ? 'Active' : 'Off'),
        ),
      );
    }),
  );

  $('empty').hidden = presets.length > 0;
  $('hint').hidden = !presets.some((p) => p.isDefault);
}

async function toggle(id, button) {
  button.disabled = true;
  const res = await chrome.runtime.sendMessage({ type: 'toggle', id, windowId });
  if (!res?.ok) showMessage(res?.error ?? 'Could not toggle preset.', true);
  await render(); // only visible if the popup is still open
}

async function openCaptureForm() {
  const { presets } = await loadState();
  form.hidden = false;
  nameInput.value = `Preset ${presets.length + 1}`;
  nameInput.select();
  showMessage('');
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const urls = await capturePinnedUrls(windowId);
  if (urls.length === 0) {
    showMessage('No pinned tabs in this window to capture.', true);
    return;
  }
  const name = nameInput.value.trim() || 'Untitled';
  try {
    await updatePresets((presets) => createPreset(presets, name, urls));
  } catch (err) {
    showMessage(err.message, true);
    return;
  }
  form.hidden = true;
  showMessage(`Saved “${name}” with ${urls.length} tab${urls.length === 1 ? '' : 's'}.`);
  render();
});

$('capture-cancel').addEventListener('click', () => { form.hidden = true; });
$('capture-btn').addEventListener('click', openCaptureForm);
$('empty-capture').addEventListener('click', openCaptureForm);
$('options-btn').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('empty-options').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

// Show the shortcut as actually bound (the user may have changed it).
const [command] = (await chrome.commands.getAll()).filter((c) => c.name === 'toggle-default');
$('hint').replaceChildren(
  command?.shortcut ? h('kbd', {}, command.shortcut) : 'Set a shortcut in chrome://extensions/shortcuts',
  command?.shortcut ? ' toggles the ★ default preset' : '',
);

render();
