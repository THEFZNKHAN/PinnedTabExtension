import { countActive, loadState, togglePreset } from './lib/core.js';

chrome.action.setBadgeBackgroundColor({ color: '#2f8f5b' });
chrome.action.setBadgeTextColor({ color: '#ffffff' });

async function focusedWindowId() {
  try {
    return (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id;
  } catch {
    return null; // no normal windows open
  }
}

async function updateBadge() {
  const windowId = await focusedWindowId();
  const n = windowId == null ? 0 : await countActive(windowId);
  await chrome.action.setBadgeText({ text: n > 0 ? String(n) : '' });
}

// Tab events arrive in bursts (e.g. closing a preset), so coalesce them.
let badgeTimer;
function scheduleBadge() {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(updateBadge, 100);
}

chrome.tabs.onRemoved.addListener(scheduleBadge);
chrome.tabs.onUpdated.addListener((_id, change) => {
  if ('pinned' in change || 'url' in change) scheduleBadge();
});
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) scheduleBadge();
});
chrome.storage.onChanged.addListener(scheduleBadge);
chrome.runtime.onStartup.addListener(scheduleBadge);
chrome.runtime.onInstalled.addListener(scheduleBadge);

async function togglePinCurrentTab() {
  const windowId = await focusedWindowId();
  if (windowId == null) return;
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (!tab) return;
  try {
    await chrome.tabs.update(tab.id, { pinned: !tab.pinned });
  } catch {
    // Some tabs, such as DevTools, cannot be pinned.
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'pin-current-tab') {
    await togglePinCurrentTab();
    return;
  }
  if (command !== 'toggle-default') return;
  const { presets } = await loadState();
  const preset = presets.find((p) => p.isDefault);
  const windowId = await focusedWindowId();
  if (!preset || windowId == null) return;
  await togglePreset(preset.id, windowId);
  scheduleBadge();
});

// The popup delegates toggling here: it closes as soon as a tab gets focus,
// which would otherwise cut the operation short.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'toggle') return;
  togglePreset(msg.id, msg.windowId)
    .then(() => sendResponse({ ok: true }), (err) => sendResponse({ ok: false, error: String(err?.message ?? err) }))
    .finally(scheduleBadge);
  return true; // keep the channel open for the async response
});
