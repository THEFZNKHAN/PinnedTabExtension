# Pin Presets

Pin Presets saves named sets of pinned tabs and opens or closes a whole set in one click. Keep a work set, a writing set, and a weekend set, and switch between them from the toolbar without pinning and unpinning tabs by hand.

The toolbar icon shows how many of your presets are currently pinned in the focused window.

## Install

Chrome  (and other Chromium browsers that support Manifest V3, such as Edge and Brave) loads the extension directly from this folder. There is no build step.

1. Clone this repository, or download it and unzip it.
2. Open the browser’s extensions page (`chrome://extensions` in Chrome).
3. Turn on **Developer mode**.
4. Choose **Load unpacked** and select the folder that contains `manifest.json`.

Pin the Pin Presets icon to the toolbar so the popup is one click away.

## Use it

### Capture what is already pinned

Pin the tabs you want in the current window, open the popup, and click **+**. Name the preset and save. The same capture is available from the empty state, and from Options when you want to add the window’s pinned tabs to a preset that already exists (URLs already in that preset are skipped).

The first preset you create is the default. The default is the one the keyboard shortcut toggles, and it is marked with a star.

### Open or close a preset

Click a preset in the popup.

- When none of its tabs are pinned in this window, they open as pinned tabs, in the saved order. The first tab in the preset is focused.
- When one of its tabs is already pinned in this window, the preset’s pinned tabs in that window close.

If a matching tab is already open, that tab is pinned. A second copy is created only when no matching tab exists.

The popup closes as soon as a tab takes focus, so the open and close runs in the background service worker and finishes after the popup is gone.

### Edit presets

Open Options from the gear icon in the popup, or from the extension’s entry on the extensions page.

- Rename a preset, or change its color.
- Add a URL. A bare host such as `github.com` is saved as `https://github.com/`.
- Reorder or remove URLs. Order is the order tabs are pinned in when the preset opens.
- Choose which preset is the default. Deleting the default preset makes the first remaining preset the default.
- Switch matching between **domain/origin** and **exact URL** (see below).

### Keyboard shortcuts

`Alt+Shift+P` pins the tab you are looking at, and unpins it when that tab is already pinned. `Alt+Shift+W` toggles the default preset in the focused window. If a combination is already taken, Chrome leaves that command unbound until you set one.

Change either binding at `chrome://extensions/shortcuts`, or from the shortcut link at the bottom of Options. The popup footer shows the bindings that are actually set, and the name of the preset the second one toggles.

## How a preset decides what to open and close

Everything below applies to the **current window**. Pinning a preset in one window leaves other windows alone. The badge counts active presets in the focused window.

**Active.** A preset is active when at least one of its URLs is open in that window as a pinned tab. A preset with no URLs cannot be toggled.

**Match by domain/origin** is the default. `https://mail.google.com/mail/u/0/` and `https://mail.google.com/#inbox` count as the same tab, so moving around inside Gmail, GitHub, or Docs still matches the preset. **Exact URL match** requires the full URL you saved, including path, query, and hash.

`chrome://`, `file://`, and any other URL with no origin always match on the full URL, even when origin matching is on.

**Shared tabs stay open.** Closing a preset removes only pinned tabs that belong to it. A tab that is also part of another preset which is still active in that window is left in place. If Gmail is in both “Work” and “Morning” and both are active, closing “Work” keeps the Gmail tab.

If the tabs being closed are the only tabs in the window, a blank tab is opened first so the window stays open.

## Data and permissions

Presets and the matching setting are stored in `chrome.storage.sync`. With Chrome Sync on, they follow the signed-in Google account to your other computers. With sync off, they stay in this browser profile. Which presets are open is just the pinned tabs in each window; that live state is not stored.

The extension asks for two permissions:

| Permission | Used for |
| --- | --- |
| `tabs` | See the window’s tabs, pin or create them, and close them when a preset toggles off |
| `storage` | Save presets and the origin-matching setting |

It does not request host permissions and does not read page contents. It does not send preset data to any server of its own.

Chrome caps each synced value at 8 KB. A very long preset list can fail to save; Options shows Chrome’s error when that happens.

## Project layout

```
manifest.json           Manifest V3: popup, options page, shortcut, permissions
background.js           Badge, keyboard shortcut, toggle requests from the popup
lib/core.js             Preset storage, URL matching, open and close
lib/dom.js              Small DOM helper and interface icons
popup.html / .js / .css Toolbar popup
options.html / .js / .css  Preset editor
theme.css               Shared dark theme
icons/                  16, 48, and 128 px toolbar icons
scripts/make_icons.py   Regenerates those icons
```

After changing a file, reload the extension from `chrome://extensions`.

The toolbar icons are already generated. To redraw them (Python standard library only):

```bash
python3 scripts/make_icons.py
```

The mark is a pushpin tilted toward the upper right, in the same blue as the interface accent (`#6f95ff`). Icons inside the popup and options page are from [Lucide](https://lucide.dev), used under the ISC license.
