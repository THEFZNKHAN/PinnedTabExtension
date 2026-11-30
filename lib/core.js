// Shared preset logic used by the background worker, popup and options page.

export const COLORS = ['#5b8cff', '#3ecf8e', '#f5a524', '#f25f5c', '#b57cff', '#2ec4d6', '#ff7ab6', '#9aa0a6'];

const DEFAULTS = { presets: [], matchByOrigin: true };

// ---- Storage ---------------------------------------------------------------

export function loadState() {
  return chrome.storage.sync.get(DEFAULTS);
}

export function savePresets(presets) {
  return chrome.storage.sync.set({ presets });
}

export function saveMatchByOrigin(matchByOrigin) {
  return chrome.storage.sync.set({ matchByOrigin });
}

// Load presets, let `mutate` change them in place, then save.
export async function updatePresets(mutate) {
  const { presets } = await loadState();
  const result = mutate(presets);
  await savePresets(presets);
  return result;
}

export function createPreset(presets, name, urls = []) {
  const preset = {
    id: crypto.randomUUID(),
    name,
    color: COLORS[presets.length % COLORS.length],
    isDefault: presets.length === 0,
    urls,
  };
  presets.push(preset);
  return preset;
}

// ---- Matching --------------------------------------------------------------

// The key two URLs are compared by: their origin, or the full normalized URL.
// Non-web URLs (chrome://, file://) have no real origin, so they always match exactly.
export function matchKey(url, byOrigin) {
  try {
    const u = new URL(url);
    return byOrigin && u.origin !== 'null' ? u.origin : u.href;
  } catch {
    return url;
  }
}

// Second-level labels that sit before the country code, as in bbc.co.uk.
const SLDS = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu']);

// The first letter of a site's main name: mail.google.com → "G", bbc.co.uk → "B".
export function siteInitial(url) {
  try {
    const parts = new URL(url).hostname.replace(/^www\./, '').split('.');
    let i = Math.max(0, parts.length - 2);
    if (i > 0 && SLDS.has(parts[i])) i--;
    return (parts[i][0] || '?').toUpperCase();
  } catch {
    return '?';
  }
}

// A tab that is still loading only has its destination in pendingUrl.
export const tabUrl = (tab) => tab.pendingUrl || tab.url || '';

export function matchingPinnedTabs(preset, tabs, byOrigin) {
  const keys = new Set(preset.urls.map((u) => matchKey(u, byOrigin)));
  return tabs.filter((t) => t.pinned && keys.has(matchKey(tabUrl(t), byOrigin)));
}

export function isActive(preset, tabs, byOrigin) {
  return matchingPinnedTabs(preset, tabs, byOrigin).length > 0;
}

export async function countActive(windowId) {
  const [{ presets, matchByOrigin }, tabs] = await Promise.all([loadState(), chrome.tabs.query({ windowId })]);
  return presets.filter((p) => isActive(p, tabs, matchByOrigin)).length;
}

// ---- Tab actions -----------------------------------------------------------

export async function capturePinnedUrls(windowId) {
  const tabs = await chrome.tabs.query({ windowId, pinned: true });
  return [...new Set(tabs.map(tabUrl).filter(Boolean))];
}

export async function togglePreset(id, windowId) {
  const [{ presets, matchByOrigin }, tabs] = await Promise.all([loadState(), chrome.tabs.query({ windowId })]);
  const preset = presets.find((p) => p.id === id);
  if (!preset || preset.urls.length === 0) return;

  if (isActive(preset, tabs, matchByOrigin)) {
    await closePreset(preset, presets, tabs, matchByOrigin, windowId);
  } else {
    await openPreset(preset, tabs, matchByOrigin, windowId);
  }
}

async function openPreset(preset, tabs, byOrigin, windowId) {
  const reused = new Set();
  let first;
  // Sequential on purpose: each newly pinned tab lands at the end of the pinned
  // strip, so processing in order preserves the preset's saved order.
  for (const url of preset.urls) {
    const key = matchKey(url, byOrigin);
    const existing = tabs.find((t) => !reused.has(t.id) && matchKey(tabUrl(t), byOrigin) === key);
    let tab;
    if (existing) {
      reused.add(existing.id);
      tab = await chrome.tabs.update(existing.id, { pinned: true });
    } else {
      tab = await chrome.tabs.create({ windowId, url, pinned: true, active: false });
    }
    first ??= tab;
  }
  if (first) await chrome.tabs.update(first.id, { active: true });
}

async function closePreset(preset, presets, tabs, byOrigin, windowId) {
  // Tabs that also belong to another active preset are left alone.
  const protectedKeys = new Set(
    presets
      .filter((p) => p.id !== preset.id && isActive(p, tabs, byOrigin))
      .flatMap((p) => p.urls.map((u) => matchKey(u, byOrigin)))
  );
  const ids = matchingPinnedTabs(preset, tabs, byOrigin)
    .filter((t) => !protectedKeys.has(matchKey(tabUrl(t), byOrigin)))
    .map((t) => t.id);
  if (ids.length === 0) return;

  // Closing every tab would close the window too; keep it alive with a new tab.
  if (ids.length === tabs.length) await chrome.tabs.create({ windowId });
  await chrome.tabs.remove(ids);
}
