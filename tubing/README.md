# Tubing — YouTube Fast Playlist Organizer

A lightweight, private Chrome Extension (Manifest V3) for `youtube.com` that adds a fast, keyboard-friendly full-screen triage workspace for managing **Watch Later (`WL`)** and splitting large playlists into smaller slash-hierarchical ones (e.g., `yoyo` → `yoyo/combos`, `yoyo/tutorials`, `yoyo/freestyles`).

![Tubing playlist organizer UI](screenshot.png)

## Features

- **Direct InnerTube API (`/youtubei/v1/`)**: Uses your active YouTube session (`ytcfg` + Web Crypto `SAPISIDHASH`)—no OAuth setup, works on Watch Later, no Data API v3 daily quota.
- **Slash-Hierarchy Sidebar**: Groups playlists like `foo`, `foo/bar`, `foo/baz` into collapsible prefix folders (with Tree/Flat toggle and instant filter).
- **Fast Full-Playlist Loading & Virtualized List**: Fetches all pages of a playlist via continuation tokens and filters instantaneously client-side by title and channel.
- **Rapid Multi-Select**: Checkboxes, `Shift + Click` range selection, `Cmd/Ctrl + A` select/deselect visible, plus keyboard navigation (`↑`/`↓` or `j`/`k`, `Space`/`x`).
- **One-Click Actions**:
  - **Move to… (`M`)**: Searchable destination picker with **Safe Move** (completes and verifies every `ADD` batch before executing any `REMOVE` batch).
  - **Copy to… (`C`)**: Add to destination without removing from source.
  - **Split → New (`S`)**: Create a new playlist with 1-click prefix suggestions (e.g., `yoyo/` when viewing `yoyo`) and immediately move or copy selected videos into it.
  - **Rename Playlist (`R`)**: Rename existing playlists (with 1-click folder prefix chips to move loose playlists into slash-grouped folders).
  - **Delete Empty Playlist**: Permanently delete your own playlists once they have 0 videos (locked for non-empty playlists as a safety guard).
  - **Saved Playlists**: Clearly separated as read-only in the sidebar with owner badge and a **Remove from library** action.
  - **Remove**: Bulk remove videos from the current playlist with confirmation.
- **Shadow DOM Isolation**: Self-contained UI with automatic YouTube Dark/Light mode support.

## Install (Load Unpacked)

1. Open `chrome://extensions` in Chrome (or Brave / Edge / Arc).
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** and select this `tubing/` folder.
4. Open (or refresh) any `https://www.youtube.com` tab.
5. Click the **Tubing** button in YouTube's top bar, or click the **Tubing** extension icon in your browser toolbar.

## Keyboard Shortcuts (inside Tubing)

| Shortcut | Action |
| --- | --- |
| `/` | Focus video search |
| `Cmd/Ctrl + A` | Select / deselect all visible videos |
| `Shift + Click` | Range select / deselect |
| `↑` / `↓` or `j` / `k` | Move row cursor (`Shift` extends selection) |
| `Space` / `x` | Toggle selection on focused row |
| `M` | Move selected to existing playlist |
| `C` | Copy selected to existing playlist |
| `S` | Split selected into a new playlist |
| `R` | Rename current playlist |
| `Delete` / `Backspace` | Remove selected from current playlist |
| `Esc` | Close modal / blur input / close Tubing |

## Privacy & Safety

- **100% local & private**: No analytics, no tracking, no external servers, and no storage of credentials. The only host permission is `https://www.youtube.com/*`, and requests go exclusively to YouTube's own `/youtubei/v1/` endpoints using your existing signed-in browser session.
- **Safe Move**: Moving videos completes and verifies every `ADD` batch (`STATUS_SUCCEEDED`) on the destination playlist before issuing any `REMOVE` batch on the source playlist. If an error occurs while adding, the move aborts before removing anything so videos aren't lost.
- **Deletion guard**: Deleting a playlist you own is locked until it has `0` videos.
- **Rate-limited batching**: Edits are chunked into batches of 30 items with a 250ms pause between requests.

## Notes

- If you already had a YouTube tab open before installing or reloading the extension, refresh that tab once so the content scripts attach.
- Tubing uses YouTube's internal InnerTube API rather than the official YouTube Data API v3 (which doesn't support Watch Later and imposes a 10,000-unit daily quota). Because InnerTube is unofficial, YouTube UI/API changes may occasionally require parser updates.

## Files

- `manifest.json` — Manifest V3 config (minimal host permission: `https://www.youtube.com/*`).
- `background.js` — Service worker handling toolbar icon clicks.
- `innertube.js` — `MAIN`-world InnerTube client (`ytcfg` extraction, `SAPISIDHASH`, pagination, batched Safe Move).
- `ui.js` — `ISOLATED`-world Shadow DOM overlay, virtualized list, hierarchy tree, and top-bar button injector.
- `styles.css` — Self-contained Shadow DOM styles with dark and light themes.
- `icons/` — Extension icons (16, 48, 128px).
