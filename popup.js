import { capturePinnedUrls, createPreset, isActive, loadState, siteInitial, updatePresets } from './lib/core.js';
import { fillIcons, h, icon } from './lib/dom.js';

const $ = (id) => document.getElementById(id);
const list = $('list');
const form = $('capture-form');
const nameInput = $('capture-name');
const MAX_STRIP = 7; // pinned-tab squares that fit in one row

fillIcons();

const windowId = (await chrome.windows.getCurrent()).id;
const commands = Object.fromEntries((await chrome.commands.getAll()).map((c) => [c.name, c]));
const pinCommand = commands['pin-current-tab'];
const toggleCommand = commands['toggle-default'];

function showMessage(text, isError = false) {
  const el = $('message');
  el.textContent = text;
  el.className = isError ? 'message error' : 'message muted';
  el.hidden = !text;
}

function renderRow(preset, active) {
  const n = preset.urls.length;
  const tabClass = active ? 'tab' : 'tab off';
  return h('li', {},
    h('button', {
      class: 'row',
      title: n ? (active ? 'Close these pinned tabs' : 'Open as pinned tabs') : 'This preset has no URLs yet',
      disabled: n === 0,
      onclick: (e) => toggle(preset.id, e.currentTarget),
    },
      h('span', { class: 'dot', style: `background:${preset.color}` }),
      h('span', { class: 'title' },
        h('span', { class: 'name' }, preset.name),
        preset.isDefault && h('span', { title: 'Default preset for the keyboard shortcut' }, icon('star', 12)),
      ),
      h('span', { class: 'status' }, active ? 'Active' : ''),
      h('span', { class: 'strip' },
        preset.urls.slice(0, MAX_STRIP).map((url) => h('span', { class: tabClass, title: url }, siteInitial(url))),
        n > MAX_STRIP && h('span', { class: 'more' }, `+${n - MAX_STRIP}`),
        h('span', { class: 'count' }, `${n} tab${n === 1 ? '' : 's'}`),
      ),
    ),
  );
}

async function render() {
  const [{ presets, matchByOrigin }, tabs] = await Promise.all([loadState(), chrome.tabs.query({ windowId })]);

  list.replaceChildren(...presets.map((p) => renderRow(p, isActive(p, tabs, matchByOrigin))));
  $('empty').hidden = presets.length > 0;

  // Name the preset the shortcut toggles, as bound (the user may have changed it).
  const preset = presets.find((p) => p.isDefault);
  $('hint').replaceChildren(
    ...(pinCommand?.shortcut
      ? [h('p', {}, h('kbd', {}, pinCommand.shortcut), 'pins or unpins this tab')]
      : [h('p', {}, 'No shortcut set to pin or unpin this tab')]),
    ...(preset ? [h('p', {}, ...(toggleCommand?.shortcut
      ? [h('kbd', {}, toggleCommand.shortcut), 'toggles', h('strong', {}, preset.name)]
      : ['No shortcut set for', h('strong', {}, preset.name)]))] : []),
  );
}

async function toggle(id, button) {
  button.disabled = true;
  const res = await chrome.runtime.sendMessage({ type: 'toggle', id, windowId });
  if (!res?.ok) showMessage(res?.error ?? 'Could not toggle preset', true);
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
    showMessage('No pinned tabs in this window to capture', true);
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
  showMessage(`Saved ${name} with ${urls.length} tab${urls.length === 1 ? '' : 's'}`);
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

render();
