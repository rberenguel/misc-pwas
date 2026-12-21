// Tubing UI (runs in ISOLATED world on https://www.youtube.com/*)
// Mounts a self-contained Shadow DOM triage workspace, injects the top-bar trigger button,
// and communicates with innertube.js (MAIN world) over window.postMessage.

(function () {
  "use strict";

  const IS_BROWSER = typeof window !== "undefined" && typeof document !== "undefined";
  if (IS_BROWSER && window.__TUBING_UI_LOADED__) {
    return;
  }
  if (IS_BROWSER) {
    window.__TUBING_UI_LOADED__ = true;
  }

  const MSG_REQ = "TUBING_RPC_REQ";
  const MSG_RES = "TUBING_RPC_RES";
  const MSG_PROGRESS = "TUBING_RPC_PROGRESS";
  const MSG_ABORT = "TUBING_RPC_ABORT";

  const ROW_HEIGHT = 54;
  const OVERSCAN = 12;

  // ---------------------------------------------------------------------------
  // Pure Helpers (Hierarchy tree, prefix suggestions, duration formatting)
  // ---------------------------------------------------------------------------

  function buildPlaylistTree(playlists) {
    // Watch Later is rendered pinned at top; tree organizes all other playlists by "/" segments.
    const root = { name: "", fullPath: "", playlist: null, children: new Map() };

    const sorted = playlists
      .filter((p) => !p.isWatchLater)
      .slice()
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));

    for (const pl of sorted) {
      const segments = pl.title
        .split("/")
        .map((s) => s.trim())
        .filter(Boolean);

      if (segments.length === 0) {
        const key = pl.id;
        root.children.set(key, {
          name: pl.title || pl.id,
          fullPath: pl.title || pl.id,
          playlist: pl,
          children: new Map()
        });
        continue;
      }

      let cursor = root;
      const pathParts = [];
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        pathParts.push(seg);
        const key = seg.toLowerCase();
        const parent = cursor;
        if (!parent.children.has(key)) {
          parent.children.set(key, {
            name: seg,
            fullPath: pathParts.join("/"),
            playlist: null,
            children: new Map()
          });
        }
        cursor = parent.children.get(key);
        if (i === segments.length - 1) {
          // If two playlists share the same case-insensitive name, keep them as siblings
          if (cursor.playlist && cursor.playlist.id !== pl.id) {
            parent.children.set(`${key}__${pl.id}`, {
              name: seg,
              fullPath: pathParts.join("/"),
              playlist: pl,
              children: new Map()
            });
          } else {
            cursor.playlist = pl;
          }
        }
      }
    }

    function toSortedArray(node) {
      const arr = Array.from(node.children.values()).map((child) => {
        const children = toSortedArray(child);
        let childrenVideoSum = 0;
        let descendantPlaylists = 0;
        for (const c of children) {
          childrenVideoSum += (typeof c.playlist?.videoCount === "number" ? c.playlist.videoCount : 0) + c.childrenVideoSum;
          descendantPlaylists += (c.playlist ? 1 : 0) + c.descendantPlaylists;
        }
        return {
          name: child.name,
          fullPath: child.fullPath,
          playlist: child.playlist,
          children,
          childrenVideoSum,
          descendantPlaylists
        };
      });
      // Folders / parents with children first, then alphabetical
      arr.sort((a, b) => {
        const aBranch = a.children.length > 0 ? 0 : 1;
        const bBranch = b.children.length > 0 ? 0 : 1;
        if (aBranch !== bBranch) return aBranch - bBranch;
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      });
      return arr;
    }

    return toSortedArray(root);
  }

  function suggestPrefixes(currentPlaylist, allPlaylists) {
    const chips = [];
    const seen = new Set();

    function add(prefix) {
      if (!prefix) return;
      const key = prefix.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      chips.push(prefix);
    }

    if (currentPlaylist && !currentPlaylist.isWatchLater && !currentPlaylist.isLiked && !currentPlaylist.isSaved) {
      const clean = currentPlaylist.title.trim().replace(/\/+$/, "");
      if (clean) {
        const parts = clean.split("/").map((s) => s.trim()).filter(Boolean);
        if (parts.length > 1) {
          // Suggest sibling prefix first (e.g. "folder/" when in "folder/sub"), then deeper ("folder/sub/")
          add(parts.slice(0, -1).join("/") + "/");
          add(clean + "/");
        } else {
          add(clean + "/");
        }
      }
    }

    // Auto-populate from existing wrapping folders across owned playlists (both top-level and nested prefixes)
    const prefixCounts = new Map();
    const prefixDisplay = new Map();
    for (const pl of allPlaylists || []) {
      if (pl.isWatchLater || pl.isLiked || pl.isSaved || !pl.title.includes("/")) continue;
      const parts = pl.title.split("/").map((s) => s.trim()).filter(Boolean);
      for (let i = 1; i < parts.length; i++) {
        const p = parts.slice(0, i).join("/") + "/";
        const k = p.toLowerCase();
        prefixCounts.set(k, (prefixCounts.get(k) || 0) + 1);
        if (!prefixDisplay.has(k)) prefixDisplay.set(k, p);
      }
    }
    const popular = Array.from(prefixCounts.entries())
      .sort((a, b) => b[1] - a[1] || prefixDisplay.get(a[0]).localeCompare(prefixDisplay.get(b[0]), undefined, { sensitivity: "base" }))
      .slice(0, 8)
      .map(([k]) => prefixDisplay.get(k));

    for (const p of popular) add(p);
    return chips;
  }

  function getDynamicPlaceholders(allPlaylists) {
    const owned = (allPlaylists || []).filter((p) => !p.isWatchLater && !p.isLiked && !p.isSaved);
    const prefixes = suggestPrefixes(null, owned);

    // Prefer an actual nested playlist if the user already has slash-grouped folders
    const nestedPl = owned.find((p) => p.title.includes("/"));
    if (prefixes.length > 0) {
      const prefix = prefixes[0];
      const matchingNested = owned.find((p) => p.title.toLowerCase().startsWith(prefix.toLowerCase()));
      return {
        prefix,
        nested: matchingNested ? matchingNested.title : `${prefix}topic`
      };
    }
    if (nestedPl) {
      const firstSeg = nestedPl.title.split("/")[0].trim();
      return { prefix: `${firstSeg}/`, nested: nestedPl.title };
    }
    if (owned.length > 0) {
      const first = owned[0].title.trim().replace(/\/+$/, "");
      if (first) {
        return { prefix: `${first}/`, nested: `${first}/subtopic` };
      }
    }
    return { prefix: "folder/", nested: "folder/subtopic" };
  }

  function formatTotalDuration(totalSeconds) {
    if (!totalSeconds || totalSeconds <= 0) return "";
    const hours = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
  }

  function matchesSearchQuery(video, query) {
    if (!query) return true;
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return true;
    const hay = `${video.title} ${video.channel}`.toLowerCase();
    for (let i = 0; i < terms.length; i++) {
      if (!hay.includes(terms[i])) return false;
    }
    return true;
  }

  // Export pure helpers when loaded in Node for automated tests
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      buildPlaylistTree,
      suggestPrefixes,
      getDynamicPlaceholders,
      formatTotalDuration,
      matchesSearchQuery
    };
    return;
  }

  // ---------------------------------------------------------------------------
  // RPC Client (ISOLATED -> MAIN via window.postMessage)
  // ---------------------------------------------------------------------------

  let nextReqId = 1;
  const pendingCalls = new Map();

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || typeof msg !== "object" || !msg.requestId) return;

    const entry = pendingCalls.get(msg.requestId);
    if (!entry) return;

    if (msg.type === MSG_PROGRESS) {
      if (entry.onProgress) entry.onProgress(msg.progress);
      return;
    }

    if (msg.type === MSG_RES) {
      pendingCalls.delete(msg.requestId);
      if (msg.ok) {
        entry.resolve(msg.result);
      } else {
        const err = new Error(msg.error?.message || "InnerTube request failed");
        err.name = msg.error?.name || "Error";
        err.safeAbortedBeforeRemove = Boolean(msg.error?.safeAbortedBeforeRemove);
        err.addedCount = msg.error?.addedCount ?? 0;
        entry.reject(err);
      }
    }
  });

  function rpcCall(method, params = {}, { onProgress, timeoutMs = 180000 } = {}) {
    const requestId = `tubing_${Date.now()}_${nextReqId++}`;
    let abortFn = () => {
      window.postMessage({ type: MSG_ABORT, requestId }, window.location.origin);
    };

    const promise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (pendingCalls.has(requestId)) {
          pendingCalls.delete(requestId);
          abortFn();
          reject(new Error(`Request "${method}" timed out.`));
        }
      }, timeoutMs);

      pendingCalls.set(requestId, {
        onProgress,
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });

      window.postMessage(
        { type: MSG_REQ, requestId, method, params },
        window.location.origin
      );
    });

    promise.abort = abortFn;
    return promise;
  }

  // ---------------------------------------------------------------------------
  // Inline SVG Icons
  // ---------------------------------------------------------------------------

  const ICONS = {
    logo: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><rect x="2" y="2.5" width="12" height="2" rx="1" fill="currentColor"/><rect x="2" y="6.8" width="12" height="2" rx="1" fill="currentColor"/><rect x="2" y="11" width="6.5" height="2" rx="1" fill="currentColor"/><path d="M10.5 10.1L14.3 12L10.5 13.9V10.1Z" fill="currentColor"/></svg>`,
    search: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>`,
    close: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>`,
    refresh: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`,
    sun: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`,
    moon: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
    clock: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
    folder: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>`,
    playlist: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h14M4 12h14M4 18h8"/><path d="M16 15l5 3-5 3v-6z" fill="currentColor" stroke="none"/></svg>`,
    chevron: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>`,
    move: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 5l7 7-7 7"/></svg>`,
    copy: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    split: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>`,
    trash: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>`,
    external: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6M10 14L21 3"/></svg>`,
    bookmark: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`,
    edit: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`
  };

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "className") node.className = v;
      else if (k === "textContent") node.textContent = v;
      else if (k === "innerHTML") node.innerHTML = v;
      else if (k === "style" && typeof v === "object") Object.assign(node.style, v);
      else if (k.startsWith("on") && typeof v === "function") {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (v === true) {
        node.setAttribute(k, "");
      } else {
        node.setAttribute(k, String(v));
      }
    }
    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child === null || child === undefined || child === false) continue;
      if (typeof child === "string" || typeof child === "number") {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  // ---------------------------------------------------------------------------
  // Application State
  // ---------------------------------------------------------------------------

  const state = {
    isOpen: false,
    theme: document.documentElement.hasAttribute("dark") ||
      window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light",

    // Playlists
    playlists: [],
    playlistsLoaded: false,
    playlistsLoading: false,
    sidebarFilter: "",
    sidebarView: "tree", // "tree" | "flat"
    collapsedPaths: new Set(),

    // Active Playlist & Videos
    activePlaylistId: null,
    activeAlertMessage: "",
    videos: [],
    filteredVideos: [],
    videosLoading: false,
    loadProgress: null, // { loaded, total }
    activeLoadReq: null,

    // Video filtering & sorting
    videoSearch: "",
    sortBy: "playlist", // "playlist" | "title" | "channel" | "duration-desc" | "duration-asc"
    onlyUnavailable: false,

    // Selection & Keyboard Cursor
    selectedUids: new Set(),
    lastAnchorIdx: -1,
    focusedIdx: -1,

    // Mutation Progress & Alerts
    busyOp: null, // { label, completed, total, indeterminate }
    alertBanner: null, // { type: "error" | "warning", message }

    // Inner Modal
    modal: null // null | { type: "move"|"copy", query, highlightIdx } | { type: "split", title, privacy, removeFromSource } | { type: "remove" }
  };

  let hostEl = null;
  let shadowRoot = null;
  let appEl = null;
  let dom = {};
  let toasts = [];
  let toastSeq = 1;

  // ---------------------------------------------------------------------------
  // Shadow DOM Mount & Skeleton
  // ---------------------------------------------------------------------------

  function ensureMounted() {
    if (hostEl && document.documentElement.contains(hostEl)) return;

    hostEl = document.createElement("div");
    hostEl.id = "tubing-overlay-host";
    hostEl.style.cssText = "position:fixed;inset:0;z-index:2147483640;pointer-events:none;";
    shadowRoot = hostEl.attachShadow({ mode: "open" });

    const styleLink = document.createElement("link");
    styleLink.rel = "stylesheet";
    styleLink.href = chrome.runtime.getURL("styles.css");
    shadowRoot.appendChild(styleLink);

    appEl = el("div", {
      className: "tubing-app",
      "data-theme": state.theme,
      hidden: true
    });
    appEl.style.pointerEvents = "auto";

    // Click backdrop to close (unless busy)
    appEl.addEventListener("mousedown", (e) => {
      if (e.target === appEl && !state.busyOp) {
        closeOverlay();
      }
    });

    const shell = buildShell();
    appEl.appendChild(shell);
    shadowRoot.appendChild(appEl);
    document.documentElement.appendChild(hostEl);
  }

  function buildShell() {
    // Header
    dom.breadcrumb = el("div", { className: "tubing-breadcrumb" });
    dom.headerBadgeSlot = el("span", { style: { display: "inline-flex", alignItems: "center" } });
    dom.headerMeta = el("span", { className: "tubing-header-meta" });
    dom.headerContextActions = el("div", { style: { display: "inline-flex", alignItems: "center", gap: "6px" } });
    dom.reloadBtn = el("button", {
      className: "btn btn-ghost btn-icon",
      title: "Reload current playlist",
      innerHTML: ICONS.refresh,
      onClick: () => {
        if (state.activePlaylistId && !state.busyOp) {
          loadPlaylistVideos(state.activePlaylistId);
        }
      }
    });
    dom.themeBtn = el("button", {
      className: "btn btn-ghost btn-icon",
      title: "Toggle dark / light theme",
      innerHTML: state.theme === "dark" ? ICONS.sun : ICONS.moon,
      onClick: toggleTheme
    });
    dom.closeBtn = el("button", {
      className: "btn btn-ghost btn-icon",
      title: "Close Tubing (Esc)",
      innerHTML: ICONS.close,
      onClick: () => {
        if (!state.busyOp) closeOverlay();
      }
    });

    const header = el("header", { className: "tubing-header" }, [
      el("div", { className: "tubing-brand" }, [
        el("span", { className: "tubing-logo", innerHTML: ICONS.logo }),
        el("span", { className: "tubing-brand-name", textContent: "Tubing" }),
        el("span", { className: "tubing-header-divider" }),
        dom.breadcrumb,
        dom.headerBadgeSlot,
        dom.headerMeta
      ]),
      el("div", { className: "tubing-header-actions" }, [
        dom.headerContextActions,
        dom.reloadBtn,
        dom.themeBtn,
        dom.closeBtn
      ])
    ]);

    // Sidebar
    dom.sidebarSearch = el("input", {
      type: "text",
      className: "input has-icon has-clear",
      placeholder: "Filter playlists… (e.g. folder/)",
      onInput: (e) => {
        state.sidebarFilter = e.target.value;
        dom.sidebarSearchClear.hidden = !state.sidebarFilter;
        renderSidebar();
      }
    });
    dom.sidebarSearchClear = el("button", {
      className: "input-clear",
      title: "Clear filter",
      innerHTML: ICONS.close,
      hidden: true,
      onClick: () => {
        state.sidebarFilter = "";
        dom.sidebarSearch.value = "";
        dom.sidebarSearchClear.hidden = true;
        renderSidebar();
        dom.sidebarSearch.focus();
      }
    });
    dom.refreshPlaylistsBtn = el("button", {
      className: "btn btn-ghost btn-icon",
      title: "Refresh playlists list",
      innerHTML: ICONS.refresh,
      onClick: () => {
        if (!state.busyOp) loadPlaylists({ keepActive: true });
      }
    });

    dom.treeViewBtn = el("button", {
      textContent: "Tree",
      className: "is-active",
      onClick: () => {
        state.sidebarView = "tree";
        dom.treeViewBtn.classList.add("is-active");
        dom.flatViewBtn.classList.remove("is-active");
        renderSidebar();
      }
    });
    dom.flatViewBtn = el("button", {
      textContent: "Flat",
      onClick: () => {
        state.sidebarView = "flat";
        dom.flatViewBtn.classList.add("is-active");
        dom.treeViewBtn.classList.remove("is-active");
        renderSidebar();
      }
    });
    dom.playlistCountLabel = el("span", { textContent: "Playlists" });
    dom.sidebarList = el("div", { className: "sidebar-list" });

    const sidebar = el("aside", { className: "tubing-sidebar" }, [
      el("div", { className: "sidebar-top" }, [
        el("div", { className: "sidebar-search-row" }, [
          el("div", { className: "input-wrap" }, [
            el("span", { className: "input-icon", innerHTML: ICONS.search }),
            dom.sidebarSearch,
            dom.sidebarSearchClear
          ]),
          dom.refreshPlaylistsBtn
        ]),
        el("div", { className: "sidebar-controls" }, [
          dom.playlistCountLabel,
          el("div", { className: "segmented" }, [dom.treeViewBtn, dom.flatViewBtn])
        ])
      ]),
      dom.sidebarList
    ]);

    // Main Toolbar
    dom.videoSearch = el("input", {
      type: "text",
      className: "input has-icon has-clear",
      placeholder: "Filter by video title or channel… (Press / to focus)",
      onInput: (e) => {
        state.videoSearch = e.target.value;
        dom.videoSearchClear.hidden = !state.videoSearch;
        recomputeFilteredVideos({ resetScroll: true });
      }
    });
    dom.videoSearchClear = el("button", {
      className: "input-clear",
      title: "Clear search",
      innerHTML: ICONS.close,
      hidden: true,
      onClick: () => {
        state.videoSearch = "";
        dom.videoSearch.value = "";
        dom.videoSearchClear.hidden = true;
        recomputeFilteredVideos({ resetScroll: true });
        dom.videoSearch.focus();
      }
    });
    dom.unavailChip = el("button", {
      className: "chip-toggle",
      hidden: true,
      onClick: () => {
        state.onlyUnavailable = !state.onlyUnavailable;
        recomputeFilteredVideos({ resetScroll: true });
      }
    });
    dom.sortSelect = el("select", {
      className: "toolbar-select",
      title: "Sort displayed videos",
      onChange: (e) => {
        state.sortBy = e.target.value;
        recomputeFilteredVideos({ resetScroll: true });
      }
    }, [
      el("option", { value: "playlist", textContent: "Order: Playlist" }),
      el("option", { value: "title", textContent: "Order: Title A–Z" }),
      el("option", { value: "channel", textContent: "Order: Channel A–Z" }),
      el("option", { value: "duration-desc", textContent: "Order: Longest first" }),
      el("option", { value: "duration-asc", textContent: "Order: Shortest first" })
    ]);

    const toolbar = el("div", { className: "toolbar" }, [
      el("div", { className: "input-wrap toolbar-search" }, [
        el("span", { className: "input-icon", innerHTML: ICONS.search }),
        dom.videoSearch,
        dom.videoSearchClear
      ]),
      dom.unavailChip,
      dom.sortSelect
    ]);

    // Action Bar
    dom.actionBar = el("div", { className: "action-bar" });

    // Progress & Alert slots
    dom.progressSlot = el("div");
    dom.alertSlot = el("div");

    // Virtualized Video Viewport
    dom.videoSpacer = el("div", { className: "video-spacer" });
    dom.videoViewport = el("div", { className: "video-viewport", tabIndex: 0 }, [
      dom.videoSpacer
    ]);
    dom.videoViewport.addEventListener("scroll", () => {
      renderVirtualRows();
    });

    const main = el("main", { className: "tubing-main" }, [
      toolbar,
      dom.actionBar,
      dom.progressSlot,
      dom.alertSlot,
      dom.videoViewport
    ]);

    // Footer
    dom.footerStatus = el("span", { textContent: "Ready" });
    const footer = el("footer", { className: "tubing-footer" }, [
      el("div", { className: "shortcut-hints" }, [
        el("span", { className: "shortcut-item" }, [el("span", { className: "kbd", textContent: "/" }), "Search"]),
        el("span", { className: "shortcut-item" }, [el("span", { className: "kbd", textContent: "⌘A" }), "Select visible"]),
        el("span", { className: "shortcut-item" }, [el("span", { className: "kbd", textContent: "Shift" }), "+ Click range"]),
        el("span", { className: "shortcut-item" }, [el("span", { className: "kbd", textContent: "M" }), "Move"]),
        el("span", { className: "shortcut-item" }, [el("span", { className: "kbd", textContent: "C" }), "Copy"]),
        el("span", { className: "shortcut-item" }, [el("span", { className: "kbd", textContent: "S" }), "Split new"]),
        el("span", { className: "shortcut-item" }, [el("span", { className: "kbd", textContent: "R" }), "Rename"]),
        el("span", { className: "shortcut-item" }, [el("span", { className: "kbd", textContent: "Esc" }), "Close"])
      ]),
      dom.footerStatus
    ]);

    // Modal & Toast Containers
    dom.modalSlot = el("div");
    dom.toastContainer = el("div", { className: "toast-container" });

    return el("div", { className: "tubing-shell" }, [
      header,
      el("div", { className: "tubing-body" }, [sidebar, main]),
      footer,
      dom.modalSlot,
      dom.toastContainer
    ]);
  }

  // ---------------------------------------------------------------------------
  // Overlay Open / Close / Theme
  // ---------------------------------------------------------------------------

  async function openOverlay() {
    ensureMounted();
    if (state.isOpen) return;

    state.isOpen = true;
    appEl.hidden = false;
    hostEl.style.pointerEvents = "auto";
    document.body.style.overflow = "hidden";

    // Sync theme with YouTube if user hasn't manually toggled
    renderAll();

    // Ping MAIN-world bridge & load playlists on first open
    try {
      const info = await rpcCall("ping", {}, { timeoutMs: 8000 });
      if (!info.signedIn) {
        state.alertBanner = {
          type: "warning",
          message: "You appear to be signed out of YouTube. Sign in to load and edit your playlists."
        };
        renderAlerts();
        return;
      }

      if (!state.playlistsLoaded) {
        const initialId = info.currentPlaylistId || "WL";
        await loadPlaylists({ preferredId: initialId });
      } else if (info.currentPlaylistId && info.currentPlaylistId !== state.activePlaylistId) {
        // Offer seamless jump if user navigated to another playlist while Tubing was closed
        const exists = state.playlists.some((p) => p.id === info.currentPlaylistId);
        if (exists) {
          selectPlaylist(info.currentPlaylistId);
        }
      }
    } catch (err) {
      state.alertBanner = {
        type: "error",
        message: `Could not connect to YouTube page context (${err.message}). Try refreshing the tab once.`
      };
      renderAlerts();
    }
  }

  function closeOverlay() {
    if (!state.isOpen) return;
    if (state.activeLoadReq) {
      state.activeLoadReq.abort();
      state.activeLoadReq = null;
    }
    state.isOpen = false;
    state.modal = null;
    renderModal();
    if (appEl) appEl.hidden = true;
    if (hostEl) hostEl.style.pointerEvents = "none";
    document.body.style.overflow = "";
  }

  function toggleOverlay() {
    if (state.isOpen) {
      if (!state.busyOp) closeOverlay();
    } else {
      openOverlay();
    }
  }

  function toggleTheme() {
    state.theme = state.theme === "dark" ? "light" : "dark";
    if (appEl) appEl.setAttribute("data-theme", state.theme);
    if (dom.themeBtn) {
      dom.themeBtn.innerHTML = state.theme === "dark" ? ICONS.sun : ICONS.moon;
    }
  }

  // ---------------------------------------------------------------------------
  // Data Loading
  // ---------------------------------------------------------------------------

  async function loadPlaylists({ preferredId = null, keepActive = false } = {}) {
    state.playlistsLoading = true;
    state.alertBanner = null;
    renderAlerts();
    renderSidebar();

    try {
      const { playlists } = await rpcCall("listPlaylists");
      state.playlists = playlists || [];
      state.playlistsLoaded = true;
      state.playlistsLoading = false;
      renderSidebar();

      let targetId = keepActive ? state.activePlaylistId : preferredId;
      if (!targetId || !state.playlists.some((p) => p.id === targetId)) {
        targetId = "WL";
      }
      selectPlaylist(targetId);
    } catch (err) {
      state.playlistsLoading = false;
      state.alertBanner = {
        type: "error",
        message: `Failed to load playlists: ${err.message}`
      };
      renderSidebar();
      renderAlerts();
    }
  }

  function selectPlaylist(playlistId) {
    if (!playlistId) return;
    if (state.busyOp) return;

    state.activePlaylistId = playlistId;
    state.selectedUids.clear();
    state.lastAnchorIdx = -1;
    state.focusedIdx = -1;
    state.videoSearch = "";
    state.onlyUnavailable = false;
    if (dom.videoSearch) dom.videoSearch.value = "";
    if (dom.videoSearchClear) dom.videoSearchClear.hidden = true;

    renderHeader();
    renderSidebar();
    loadPlaylistVideos(playlistId);
  }

  async function loadPlaylistVideos(playlistId) {
    if (state.activeLoadReq) {
      state.activeLoadReq.abort();
      state.activeLoadReq = null;
    }

    state.videos = [];
    state.filteredVideos = [];
    state.activeAlertMessage = "";
    state.videosLoading = true;
    state.loadProgress = { loaded: 0, total: null };
    state.alertBanner = null;
    renderHeader();
    renderActionBar();
    renderProgress();
    renderAlerts();
    renderVirtualRows();

    const plForReq = state.playlists.find((p) => p.id === playlistId);
    const req = rpcCall(
      "getPlaylistVideos",
      { playlistId, browseId: plForReq?.browseId || null },
      {
        onProgress: (prog) => {
          if (state.activePlaylistId !== playlistId) return;
          state.loadProgress = { loaded: prog.loaded || 0, total: prog.total ?? null };
          renderProgress();
        }
      }
    );
    state.activeLoadReq = req;

    try {
      const result = await req;
      if (state.activePlaylistId !== playlistId) return;

      state.activeLoadReq = null;
      state.videosLoading = false;
      state.loadProgress = null;
      state.videos = result.videos || [];
      state.activeAlertMessage = result.alertMessage || "";

      // Keep sidebar metadata accurate without clobbering saved playlist counts when 0 items load
      const pl = state.playlists.find((p) => p.id === playlistId);
      if (pl) {
        if (result.isSaved && !pl.isEditable) pl.isSaved = true;
        if (result.isEditable) {
          pl.isEditable = true;
          pl.isSaved = false;
        }
        if (result.ownerName && !pl.ownerName) pl.ownerName = result.ownerName;
        if (result.unsaveCommand && !pl.unsaveCommand) pl.unsaveCommand = result.unsaveCommand;
        if (result.title && !pl.isWatchLater && !pl.title) pl.title = result.title;
        if (state.videos.length > 0 || (!pl.isSaved && !result.alertMessage)) {
          pl.videoCount = state.videos.length;
        } else if (typeof result.expectedCount === "number" && result.expectedCount > 0) {
          pl.videoCount = result.expectedCount;
        }
      }

      recomputeFilteredVideos({ resetScroll: true });
      renderHeader();
      renderSidebar();
      renderProgress();
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (state.activePlaylistId !== playlistId) return;

      state.activeLoadReq = null;
      state.videosLoading = false;
      state.loadProgress = null;
      state.alertBanner = {
        type: "error",
        message: `Failed to load playlist videos: ${err.message}`
      };
      renderProgress();
      renderAlerts();
      renderVirtualRows();
    }
  }

  function recomputeFilteredVideos({ resetScroll = false } = {}) {
    let list = state.videos;

    if (state.onlyUnavailable) {
      list = list.filter((v) => !v.isPlayable);
    }

    if (state.videoSearch.trim()) {
      list = list.filter((v) => matchesSearchQuery(v, state.videoSearch));
    }

    if (state.sortBy !== "playlist") {
      list = list.slice();
      if (state.sortBy === "title") {
        list.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
      } else if (state.sortBy === "channel") {
        list.sort((a, b) => a.channel.localeCompare(b.channel, undefined, { sensitivity: "base" }) || a.index - b.index);
      } else if (state.sortBy === "duration-desc") {
        list.sort((a, b) => b.durationSeconds - a.durationSeconds || a.index - b.index);
      } else if (state.sortBy === "duration-asc") {
        list.sort((a, b) => a.durationSeconds - b.durationSeconds || a.index - b.index);
      }
    }

    state.filteredVideos = list;

    // Update unavailable filter chip visibility
    const unavailCount = state.videos.reduce((acc, v) => acc + (v.isPlayable ? 0 : 1), 0);
    if (dom.unavailChip) {
      dom.unavailChip.hidden = unavailCount === 0;
      dom.unavailChip.textContent = `Unavailable (${unavailCount})`;
      dom.unavailChip.classList.toggle("is-active", state.onlyUnavailable);
    }

    if (resetScroll && dom.videoViewport) {
      dom.videoViewport.scrollTop = 0;
    }
    if (state.focusedIdx >= state.filteredVideos.length) {
      state.focusedIdx = state.filteredVideos.length - 1;
    }

    renderActionBar();
    renderVirtualRows();
    renderFooterStatus();
  }

  // ---------------------------------------------------------------------------
  // Selection Logic
  // ---------------------------------------------------------------------------

  function getSelectedVideos() {
    if (state.selectedUids.size === 0) return [];
    // Preserve playlist order for deterministic destination ordering
    return state.videos.filter((v) => state.selectedUids.has(v.uid));
  }

  function handleRowClick(filteredIdx, event) {
    const video = state.filteredVideos[filteredIdx];
    if (!video) return;

    const wantSelect = !state.selectedUids.has(video.uid);

    if (event.shiftKey && state.lastAnchorIdx >= 0 && state.lastAnchorIdx < state.filteredVideos.length) {
      const start = Math.min(state.lastAnchorIdx, filteredIdx);
      const end = Math.max(state.lastAnchorIdx, filteredIdx);
      for (let i = start; i <= end; i++) {
        const item = state.filteredVideos[i];
        if (wantSelect) state.selectedUids.add(item.uid);
        else state.selectedUids.delete(item.uid);
      }
    } else {
      if (wantSelect) state.selectedUids.add(video.uid);
      else state.selectedUids.delete(video.uid);
      state.lastAnchorIdx = filteredIdx;
    }

    state.focusedIdx = filteredIdx;
    renderActionBar();
    renderVirtualRows();
  }

  function toggleSelectAllVisible() {
    const visible = state.filteredVideos;
    if (visible.length === 0) return;

    const allVisibleSelected = visible.every((v) => state.selectedUids.has(v.uid));
    if (allVisibleSelected) {
      for (const v of visible) state.selectedUids.delete(v.uid);
    } else {
      for (const v of visible) state.selectedUids.add(v.uid);
    }
    renderActionBar();
    renderVirtualRows();
  }

  function invertVisibleSelection() {
    for (const v of state.filteredVideos) {
      if (state.selectedUids.has(v.uid)) state.selectedUids.delete(v.uid);
      else state.selectedUids.add(v.uid);
    }
    renderActionBar();
    renderVirtualRows();
  }

  function clearSelection() {
    state.selectedUids.clear();
    state.lastAnchorIdx = -1;
    renderActionBar();
    renderVirtualRows();
  }

  function ensureFocusedRowVisible() {
    if (!dom.videoViewport || state.focusedIdx < 0) return;
    const top = state.focusedIdx * ROW_HEIGHT;
    const bottom = top + ROW_HEIGHT;
    const viewTop = dom.videoViewport.scrollTop;
    const viewBottom = viewTop + dom.videoViewport.clientHeight;
    if (top < viewTop) {
      dom.videoViewport.scrollTop = top;
    } else if (bottom > viewBottom) {
      dom.videoViewport.scrollTop = bottom - dom.videoViewport.clientHeight;
    }
  }

  // ---------------------------------------------------------------------------
  // Write Operations (Move, Copy, Split/Create, Remove)
  // ---------------------------------------------------------------------------

  function getActivePlaylist() {
    return state.playlists.find((p) => p.id === state.activePlaylistId) || null;
  }

  function removeVideosFromLocalState(removedUids) {
    state.videos = state.videos.filter((v) => !removedUids.has(v.uid));
    for (let i = 0; i < state.videos.length; i++) {
      state.videos[i].index = i + 1;
    }
    for (const uid of removedUids) {
      state.selectedUids.delete(uid);
    }
    const active = getActivePlaylist();
    if (active) active.videoCount = state.videos.length;
    recomputeFilteredVideos();
    renderHeader();
    renderSidebar();
  }

  async function executeMoveOrCopy(targetPlaylist, { copyOnly = false } = {}) {
    const selected = getSelectedVideos();
    const source = getActivePlaylist();
    if (!source || !targetPlaylist || selected.length === 0) return;
    if (!copyOnly && source.id === targetPlaylist.id) {
      showToast("Source and destination playlists are the same.", { type: "error" });
      return;
    }

    state.modal = null;
    state.alertBanner = null;
    state.busyOp = {
      label: copyOnly
        ? `Copying to "${targetPlaylist.title}"…`
        : `Adding to "${targetPlaylist.title}"…`,
      completed: 0,
      total: copyOnly ? selected.length : selected.length * 2,
      indeterminate: false
    };
    renderModal();
    renderAlerts();
    renderActionBar();
    renderProgress();

    try {
      if (copyOnly) {
        await rpcCall(
          "addVideos",
          { playlistId: targetPlaylist.id, videos: selected },
          {
            onProgress: (p) => {
              state.busyOp = {
                label: `Copying to "${targetPlaylist.title}" (${p.completed}/${p.total})…`,
                completed: p.completed,
                total: p.total,
                indeterminate: false
              };
              renderProgress();
            }
          }
        );

        if (typeof targetPlaylist.videoCount === "number") {
          targetPlaylist.videoCount += selected.length;
        }
        state.busyOp = null;
        renderSidebar();
        renderActionBar();
        renderProgress();
        showToast(`Copied ${selected.length} video${selected.length === 1 ? "" : "s"} to "${targetPlaylist.title}".`, {
          type: "success",
          actionLabel: "Open",
          onAction: () => selectPlaylist(targetPlaylist.id)
        });
      } else {
        await rpcCall(
          "moveVideos",
          {
            sourcePlaylistId: source.id,
            targetPlaylistId: targetPlaylist.id,
            videos: selected
          },
          {
            onProgress: (p) => {
              const phaseLabel =
                p.phase === "adding"
                  ? `Adding to "${targetPlaylist.title}" (${p.completed}/${p.total})…`
                  : `Removing from "${source.title}" (${p.completed}/${p.total})…`;
              state.busyOp = {
                label: phaseLabel,
                completed: p.overallCompleted ?? p.completed,
                total: p.overallTotal ?? p.total,
                indeterminate: false
              };
              renderProgress();
            }
          }
        );

        if (typeof targetPlaylist.videoCount === "number") {
          targetPlaylist.videoCount += selected.length;
        }
        const removedSet = new Set(selected.map((v) => v.uid));
        state.busyOp = null;
        removeVideosFromLocalState(removedSet);
        renderProgress();
        showToast(`Moved ${selected.length} video${selected.length === 1 ? "" : "s"} to "${targetPlaylist.title}".`, {
          type: "success",
          actionLabel: "Open",
          onAction: () => selectPlaylist(targetPlaylist.id)
        });
      }
    } catch (err) {
      state.busyOp = null;
      state.alertBanner = {
        type: err.safeAbortedBeforeRemove ? "warning" : "error",
        message: err.message
      };
      renderAlerts();
      renderActionBar();
      renderProgress();
    }
  }

  async function executeSplitCreate({ title, privacyStatus, removeFromSource }) {
    const trimmed = (title || "").trim();
    const selected = getSelectedVideos();
    const source = getActivePlaylist();
    if (!trimmed || !source || selected.length === 0) return;

    state.modal = null;
    state.alertBanner = null;
    const copyOnly = !removeFromSource;
    state.busyOp = {
      label: `Creating "${trimmed}"…`,
      completed: 0,
      total: copyOnly ? selected.length : selected.length * 2,
      indeterminate: true
    };
    renderModal();
    renderAlerts();
    renderActionBar();
    renderProgress();

    try {
      const res = await rpcCall(
        "createAndMoveVideos",
        {
          sourcePlaylistId: source.id,
          title: trimmed,
          privacyStatus,
          videos: selected,
          copyOnly
        },
        {
          onProgress: (p) => {
            let label = `Creating "${trimmed}"…`;
            let indeterminate = p.phase === "creating";
            if (p.phase === "adding") {
              label = `Adding to "${trimmed}" (${p.completed}/${p.total})…`;
            } else if (p.phase === "removing") {
              label = `Removing from "${source.title}" (${p.completed}/${p.total})…`;
            }
            state.busyOp = {
              label,
              completed: p.overallCompleted ?? p.completed,
              total: p.overallTotal ?? Math.max(1, p.total),
              indeterminate
            };
            renderProgress();
          }
        }
      );

      // Insert newly created playlist into local sidebar immediately
      if (res.playlist && !state.playlists.some((p) => p.id === res.playlist.id)) {
        state.playlists.push(res.playlist);
      }

      state.busyOp = null;
      if (!copyOnly) {
        const removedSet = new Set(selected.map((v) => v.uid));
        removeVideosFromLocalState(removedSet);
      } else {
        renderSidebar();
        renderActionBar();
      }
      renderProgress();

      const verb = copyOnly ? "Created & copied" : "Split";
      showToast(
        `${verb} ${selected.length} video${selected.length === 1 ? "" : "s"} into "${trimmed}".`,
        {
          type: "success",
          actionLabel: "Open",
          onAction: () => selectPlaylist(res.playlist.id)
        }
      );
    } catch (err) {
      state.busyOp = null;
      state.alertBanner = {
        type: err.safeAbortedBeforeRemove ? "warning" : "error",
        message: err.message
      };
      renderAlerts();
      renderActionBar();
      renderProgress();
    }
  }

  async function executeRemoveSelected() {
    const selected = getSelectedVideos();
    const source = getActivePlaylist();
    if (!source || selected.length === 0) return;

    state.modal = null;
    state.alertBanner = null;
    state.busyOp = {
      label: `Removing from "${source.title}"…`,
      completed: 0,
      total: selected.length,
      indeterminate: false
    };
    renderModal();
    renderAlerts();
    renderActionBar();
    renderProgress();

    try {
      await rpcCall(
        "removeVideos",
        { playlistId: source.id, videos: selected },
        {
          onProgress: (p) => {
            state.busyOp = {
              label: `Removing from "${source.title}" (${p.completed}/${p.total})…`,
              completed: p.completed,
              total: p.total,
              indeterminate: false
            };
            renderProgress();
          }
        }
      );

      const removedSet = new Set(selected.map((v) => v.uid));
      state.busyOp = null;
      removeVideosFromLocalState(removedSet);
      renderProgress();
      showToast(
        `Removed ${selected.length} video${selected.length === 1 ? "" : "s"} from "${source.title}".`,
        { type: "success" }
      );
    } catch (err) {
      state.busyOp = null;
      state.alertBanner = {
        type: "error",
        message: `Remove failed: ${err.message}`
      };
      renderAlerts();
      renderActionBar();
      renderProgress();
    }
  }

  async function executeRenamePlaylist(playlist, newTitle) {
    const trimmed = (newTitle || "").trim();
    if (!playlist || !trimmed) return;
    if (trimmed === playlist.title) {
      closeModal();
      return;
    }

    state.modal = null;
    state.alertBanner = null;
    state.busyOp = {
      label: `Renaming "${playlist.title}" to "${trimmed}"…`,
      completed: 0,
      total: 1,
      indeterminate: true
    };
    renderModal();
    renderAlerts();
    renderActionBar();
    renderProgress();

    try {
      await rpcCall("renamePlaylist", { playlistId: playlist.id, title: trimmed });
      const oldTitle = playlist.title;
      playlist.title = trimmed;
      state.busyOp = null;
      renderHeader();
      renderSidebar();
      renderActionBar();
      renderProgress();
      showToast(`Renamed "${oldTitle}" → "${trimmed}".`, { type: "success" });
    } catch (err) {
      state.busyOp = null;
      state.alertBanner = {
        type: "error",
        message: `Rename failed: ${err.message}`
      };
      renderAlerts();
      renderActionBar();
      renderProgress();
    }
  }

  async function executeRemoveSavedPlaylist(playlist) {
    if (!playlist) return;

    state.modal = null;
    state.alertBanner = null;
    state.busyOp = {
      label: `Removing "${playlist.title}" from library…`,
      completed: 0,
      total: 1,
      indeterminate: true
    };
    renderModal();
    renderAlerts();
    renderActionBar();
    renderProgress();

    try {
      await rpcCall("removeSavedPlaylist", {
        playlistId: playlist.id,
        unsaveCommand: playlist.unsaveCommand || null
      });
      const removedTitle = playlist.title;
      const wasActive = state.activePlaylistId === playlist.id;
      state.playlists = state.playlists.filter((p) => p.id !== playlist.id);
      state.busyOp = null;
      renderProgress();
      renderSidebar();
      if (wasActive) {
        selectPlaylist("WL");
      } else {
        renderHeader();
        renderActionBar();
      }
      showToast(`Removed "${removedTitle}" from your library.`, { type: "success" });
    } catch (err) {
      state.busyOp = null;
      state.alertBanner = {
        type: "error",
        message: `Could not remove saved playlist: ${err.message}`
      };
      renderAlerts();
      renderActionBar();
      renderProgress();
    }
  }

  async function executeDeletePlaylist(playlist) {
    if (!playlist || !canDeleteActivePlaylist(playlist)) return;

    state.modal = null;
    state.alertBanner = null;
    state.busyOp = {
      label: `Deleting "${playlist.title}"…`,
      completed: 0,
      total: 1,
      indeterminate: true
    };
    renderModal();
    renderAlerts();
    renderActionBar();
    renderProgress();

    try {
      await rpcCall("deletePlaylist", { playlistId: playlist.id });
      const deletedTitle = playlist.title;
      state.playlists = state.playlists.filter((p) => p.id !== playlist.id);
      state.busyOp = null;
      renderProgress();
      renderSidebar();
      selectPlaylist("WL");
      showToast(`Deleted empty playlist "${deletedTitle}".`, { type: "success" });
    } catch (err) {
      state.busyOp = null;
      state.alertBanner = {
        type: "error",
        message: `Could not delete playlist: ${err.message}`
      };
      renderAlerts();
      renderActionBar();
      renderProgress();
    }
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  function renderAll() {
    renderHeader();
    renderSidebar();
    renderActionBar();
    renderProgress();
    renderAlerts();
    renderVirtualRows();
    renderFooterStatus();
    renderModal();
  }

  function canRenamePlaylist(pl) {
    return Boolean(pl && !pl.isWatchLater && !pl.isLiked && !pl.isSaved);
  }

  function canDeleteActivePlaylist(pl) {
    return Boolean(
      canRenamePlaylist(pl) &&
      pl.id === state.activePlaylistId &&
      !state.videosLoading &&
      state.videos.length === 0
    );
  }

  function renderHeader() {
    if (!dom.breadcrumb) return;
    dom.breadcrumb.innerHTML = "";
    dom.headerBadgeSlot.innerHTML = "";
    dom.headerContextActions.innerHTML = "";

    const pl = getActivePlaylist();
    if (!pl) {
      dom.breadcrumb.appendChild(el("span", { className: "tubing-crumb-seg is-last", textContent: "Select a playlist" }));
      dom.headerMeta.textContent = "";
      return;
    }

    const parts = pl.title.split("/").map((s) => s.trim()).filter(Boolean);
    if (parts.length <= 1) {
      dom.breadcrumb.appendChild(el("span", { className: "tubing-crumb-seg is-last", textContent: pl.title }));
    } else {
      parts.forEach((part, idx) => {
        if (idx > 0) {
          dom.breadcrumb.appendChild(el("span", { className: "tubing-crumb-sep", textContent: "/" }));
        }
        dom.breadcrumb.appendChild(
          el("span", {
            className: `tubing-crumb-seg${idx === parts.length - 1 ? " is-last" : ""}`,
            textContent: part
          })
        );
      });
    }

    if (pl.isSaved) {
      dom.headerBadgeSlot.appendChild(
        el("span", {
          className: "badge-saved",
          title: pl.ownerName
            ? `Saved playlist from ${pl.ownerName} (read-only)`
            : "Saved playlist from another user (read-only)"
        }, [
          el("span", { innerHTML: ICONS.bookmark, style: { display: "inline-flex" } }),
          pl.ownerName ? `Saved · ${pl.ownerName}` : "Saved"
        ])
      );
    }

    if (canRenamePlaylist(pl)) {
      dom.headerContextActions.appendChild(
        el("button", {
          className: "btn btn-sm",
          disabled: Boolean(state.busyOp),
          title: "Rename this playlist (R)",
          onClick: () => openRenameModal(pl)
        }, [
          el("span", { innerHTML: ICONS.edit, style: { display: "inline-flex" } }),
          "Rename"
        ])
      );
      const canDelete = canDeleteActivePlaylist(pl);
      dom.headerContextActions.appendChild(
        el("button", {
          className: canDelete ? "btn btn-danger btn-sm" : "btn btn-ghost btn-icon btn-sm",
          disabled: Boolean(state.busyOp) || !canDelete,
          title: canDelete
            ? "Delete this empty playlist"
            : "Move or remove all videos first (0 videos required to delete)",
          onClick: () => {
            if (canDelete) openDeletePlaylistModal(pl);
          }
        }, canDelete
          ? [el("span", { innerHTML: ICONS.trash, style: { display: "inline-flex" } }), "Delete"]
          : [el("span", { innerHTML: ICONS.trash, style: { display: "inline-flex" } })]
        )
      );
    } else if (pl.isSaved) {
      dom.headerContextActions.appendChild(
        el("a", {
          className: "btn btn-sm",
          href: `https://www.youtube.com/playlist?list=${encodeURIComponent(pl.id)}`,
          target: "_blank",
          rel: "noopener noreferrer",
          title: "Open this playlist on YouTube",
          style: { textDecoration: "none" }
        }, [
          el("span", { innerHTML: ICONS.external, style: { display: "inline-flex" } }),
          "Open"
        ])
      );
      dom.headerContextActions.appendChild(
        el("button", {
          className: "btn btn-danger btn-sm",
          disabled: Boolean(state.busyOp),
          title: "Remove this saved playlist from your YouTube library",
          onClick: () => openUnsaveModal(pl)
        }, [
          el("span", { innerHTML: ICONS.trash, style: { display: "inline-flex" } }),
          "Remove from library"
        ])
      );
    }

    const totalSec = state.videos.reduce((acc, v) => acc + (v.durationSeconds || 0), 0);
    const durText = formatTotalDuration(totalSec);
    if (state.videosLoading) {
      dom.headerMeta.textContent = "Loading…";
    } else if (pl.isSaved && state.videos.length === 0 && typeof pl.videoCount === "number" && pl.videoCount > 0) {
      dom.headerMeta.textContent = `· ${pl.videoCount} videos on YouTube`;
    } else {
      const countStr = `${state.videos.length} video${state.videos.length === 1 ? "" : "s"}`;
      dom.headerMeta.textContent = durText ? `· ${countStr} · ${durText}` : `· ${countStr}`;
    }
  }

  function renderSidebar() {
    if (!dom.sidebarList) return;
    dom.sidebarList.innerHTML = "";

    if (dom.sidebarSearch && state.playlists.length > 0) {
      const ex = getDynamicPlaceholders(state.playlists);
      dom.sidebarSearch.placeholder = `Filter playlists… (e.g. ${ex.prefix})`;
    }

    const ownedAll = state.playlists.filter((p) => !p.isWatchLater && !p.isSaved);
    const savedAll = state.playlists.filter((p) => !p.isWatchLater && p.isSaved);
    dom.playlistCountLabel.textContent = state.playlistsLoading
      ? "Loading playlists…"
      : savedAll.length > 0
        ? `${ownedAll.length} own · ${savedAll.length} saved`
        : `${ownedAll.length} playlist${ownedAll.length === 1 ? "" : "s"}`;

    if (state.playlistsLoading && state.playlists.length === 0) {
      dom.sidebarList.appendChild(
        el("div", { className: "empty-state", style: { padding: "28px 12px" } }, [
          el("span", { className: "spinner" }),
          el("span", { className: "empty-state-sub", textContent: "Fetching your playlists…" })
        ])
      );
      return;
    }

    const filter = state.sidebarFilter.trim().toLowerCase();

    // Pinned Watch Later
    const wl = state.playlists.find((p) => p.isWatchLater);
    if (wl && (!filter || "watch later wl".includes(filter))) {
      dom.sidebarList.appendChild(renderSidebarPlaylistRow(wl, { depth: 0, icon: ICONS.clock }));
    }

    const matchingOwned = filter
      ? ownedAll.filter((p) => p.title.toLowerCase().includes(filter))
      : ownedAll;
    const matchingSaved = filter
      ? savedAll.filter((p) => p.title.toLowerCase().includes(filter) || (p.ownerName || "").toLowerCase().includes(filter))
      : savedAll;

    dom.sidebarList.appendChild(el("div", { className: "sidebar-section-label", textContent: "Playlists" }));

    if (matchingOwned.length === 0) {
      dom.sidebarList.appendChild(
        el("div", {
          className: "empty-state-sub",
          style: { padding: "8px 10px" },
          textContent: filter ? `No owned playlists match "${state.sidebarFilter}"` : "No custom playlists found."
        })
      );
    } else if (state.sidebarView === "flat") {
      const sorted = matchingOwned
        .slice()
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
      for (const pl of sorted) {
        dom.sidebarList.appendChild(renderSidebarPlaylistRow(pl, { depth: 0, icon: ICONS.playlist }));
      }
    } else {
      // Hierarchical Tree View
      const tree = buildPlaylistTree(matchingOwned);
      const forceExpand = Boolean(filter);

      function renderTreeNodes(nodes, depth) {
        for (const node of nodes) {
          const hasChildren = node.children.length > 0;
          const isCollapsed = !forceExpand && state.collapsedPaths.has(node.fullPath);

          if (node.playlist) {
            dom.sidebarList.appendChild(
              renderSidebarPlaylistRow(node.playlist, {
                depth,
                label: node.name,
                icon: hasChildren ? ICONS.folder : ICONS.playlist,
                hasChildren,
                childrenVideoSum: hasChildren ? node.childrenVideoSum : null,
                descendantPlaylists: node.descendantPlaylists,
                isCollapsed,
                onToggleCollapse: () => {
                  if (state.collapsedPaths.has(node.fullPath)) {
                    state.collapsedPaths.delete(node.fullPath);
                  } else {
                    state.collapsedPaths.add(node.fullPath);
                  }
                  renderSidebar();
                }
              })
            );
          } else {
            // Virtual prefix folder (no playlist of its own; shows sum of descendant videos)
            const subPlCount = node.descendantPlaylists;
            const row = el(
              "div",
              {
                className: "pl-row is-virtual",
                style: { paddingLeft: `${8 + depth * 14}px` },
                title: `${node.fullPath} — ${subPlCount} sub-playlist${subPlCount === 1 ? "" : "s"}, ${node.childrenVideoSum} video${node.childrenVideoSum === 1 ? "" : "s"} total`,
                onClick: () => {
                  if (state.collapsedPaths.has(node.fullPath)) {
                    state.collapsedPaths.delete(node.fullPath);
                  } else {
                    state.collapsedPaths.add(node.fullPath);
                  }
                  renderSidebar();
                }
              },
              [
                el("button", {
                  className: `pl-chevron${isCollapsed ? " is-collapsed" : ""}`,
                  innerHTML: ICONS.chevron,
                  tabIndex: -1
                }),
                el("span", { className: "pl-icon", innerHTML: ICONS.folder }),
                el("span", { className: "pl-name", textContent: node.name }),
                el("span", { className: "pl-counts" }, [
                  el("span", {
                    className: "pl-count-sub",
                    title: "Total videos in sub-playlists",
                    textContent: String(node.childrenVideoSum)
                  })
                ])
              ]
            );
            dom.sidebarList.appendChild(row);
          }

          if (hasChildren && !isCollapsed) {
            renderTreeNodes(node.children, depth + 1);
          }
        }
      }

      renderTreeNodes(tree, 0);
    }

    // Dedicated section for saved external playlists (from other users)
    if (matchingSaved.length > 0) {
      dom.sidebarList.appendChild(
        el("div", {
          className: "sidebar-section-label",
          style: { marginTop: "8px" },
          textContent: `Saved (Read-Only · ${matchingSaved.length})`
        })
      );
      const sortedSaved = matchingSaved
        .slice()
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
      for (const pl of sortedSaved) {
        dom.sidebarList.appendChild(
          renderSidebarPlaylistRow(pl, { depth: 0, icon: ICONS.bookmark })
        );
      }
    }
  }

  function renderSidebarPlaylistRow(
    pl,
    {
      depth = 0,
      label = pl.title,
      icon = ICONS.playlist,
      hasChildren = false,
      childrenVideoSum = null,
      descendantPlaylists = 0,
      isCollapsed = false,
      onToggleCollapse = null
    } = {}
  ) {
    const isActive = pl.id === state.activePlaylistId;

    const leading = hasChildren
      ? el("button", {
          className: `pl-chevron${isCollapsed ? " is-collapsed" : ""}`,
          innerHTML: ICONS.chevron,
          title: isCollapsed ? "Expand" : "Collapse",
          onClick: (e) => {
            e.stopPropagation();
            if (onToggleCollapse) onToggleCollapse();
          }
        })
      : el("span", { className: "pl-chevron-spacer" });

    let hoverAction = null;
    if (canRenamePlaylist(pl)) {
      hoverAction = el("button", {
        className: "pl-row-action",
        title: `Rename "${pl.title}"`,
        innerHTML: ICONS.edit,
        onClick: (e) => {
          e.stopPropagation();
          if (!state.busyOp) openRenameModal(pl);
        }
      });
    } else if (pl.isSaved) {
      hoverAction = el("button", {
        className: "pl-row-action is-danger",
        title: `Remove "${pl.title}" from library`,
        innerHTML: ICONS.trash,
        onClick: (e) => {
          e.stopPropagation();
          if (!state.busyOp) openUnsaveModal(pl);
        }
      });
    }

    let tooltip = pl.title;
    if (pl.isSaved) {
      tooltip = `${pl.title} — Saved playlist${pl.ownerName ? ` by ${pl.ownerName}` : ""} (read-only)`;
    } else if (hasChildren && childrenVideoSum !== null) {
      const own = typeof pl.videoCount === "number" ? pl.videoCount : 0;
      tooltip = `${pl.title} — ${own} own + ${childrenVideoSum} in ${descendantPlaylists} sub-playlist${descendantPlaylists === 1 ? "" : "s"} (${own + childrenVideoSum} total)`;
    }

    const countNodes = [];
    if (pl.videoCount != null) {
      countNodes.push(
        el("span", {
          className: "pl-count",
          title: hasChildren ? "Videos directly in this playlist" : undefined,
          textContent: String(pl.videoCount)
        })
      );
    }
    if (hasChildren && childrenVideoSum !== null) {
      countNodes.push(
        el("span", {
          className: "pl-count-sub",
          title: "Total videos in sub-playlists",
          textContent: `+${childrenVideoSum}`
        })
      );
    }

    return el(
      "div",
      {
        className: `pl-row${isActive ? " is-active" : ""}${pl.isSaved ? " is-saved" : ""}`,
        style: { paddingLeft: `${8 + depth * 14}px` },
        title: tooltip,
        onClick: () => selectPlaylist(pl.id)
      },
      [
        leading,
        el("span", { className: "pl-icon", innerHTML: icon }),
        el("span", { className: "pl-name", textContent: label }),
        hoverAction,
        countNodes.length > 0 ? el("span", { className: "pl-counts" }, countNodes) : null
      ]
    );
  }

  function renderActionBar() {
    if (!dom.actionBar) return;
    dom.actionBar.innerHTML = "";

    const totalSel = state.selectedUids.size;
    const visibleSel = state.filteredVideos.reduce(
      (acc, v) => acc + (state.selectedUids.has(v.uid) ? 1 : 0),
      0
    );
    const hiddenSel = totalSel - visibleSel;
    const allVisibleSelected =
      state.filteredVideos.length > 0 && visibleSel === state.filteredVideos.length;
    const activePl = getActivePlaylist();
    const isReadOnlySource = Boolean(activePl?.isSaved);
    const disabled = Boolean(state.busyOp) || totalSel === 0;
    const mutateSourceDisabled = disabled || isReadOnlySource;

    dom.actionBar.classList.toggle("has-selection", totalSel > 0);

    const selectAllBtn = el("button", {
      className: "btn btn-sm",
      disabled: state.filteredVideos.length === 0 || Boolean(state.busyOp),
      textContent: allVisibleSelected
        ? `Deselect visible (${state.filteredVideos.length})`
        : `Select visible (${state.filteredVideos.length})`,
      onClick: toggleSelectAllVisible
    });

    const leftNodes = [selectAllBtn];

    if (totalSel > 0) {
      leftNodes.push(
        el("span", { className: "selection-badge" }, [
          `${totalSel} selected`,
          hiddenSel > 0
            ? el("span", { className: "selection-sub", textContent: `(${hiddenSel} hidden by filter)` })
            : null
        ]),
        el("button", {
          className: "btn btn-ghost btn-sm",
          textContent: "Invert",
          disabled: Boolean(state.busyOp),
          onClick: invertVisibleSelection
        }),
        el("button", {
          className: "btn btn-ghost btn-sm",
          textContent: "Clear",
          disabled: Boolean(state.busyOp),
          onClick: clearSelection
        })
      );
    } else if (state.videoSearch.trim() || state.onlyUnavailable) {
      leftNodes.push(
        el("span", {
          className: "selection-sub",
          textContent: `Showing ${state.filteredVideos.length} of ${state.videos.length}`
        })
      );
    }

    const actions = el("div", { className: "selection-actions" }, [
      el("button", {
        className: "btn",
        disabled: mutateSourceDisabled,
        title: isReadOnlySource
          ? "Saved playlist is read-only — use Copy to… instead"
          : "Move selected videos to an existing playlist (M)",
        onClick: () => openPickerModal("move")
      }, [
        el("span", { innerHTML: ICONS.move }),
        "Move to…",
        el("span", { className: "kbd", textContent: "M" })
      ]),
      el("button", {
        className: "btn",
        disabled,
        title: "Copy selected videos to an existing playlist (C)",
        onClick: () => openPickerModal("copy")
      }, [
        el("span", { innerHTML: ICONS.copy }),
        "Copy to…",
        el("span", { className: "kbd", textContent: "C" })
      ]),
      el("button", {
        className: "btn btn-primary",
        disabled,
        title: isReadOnlySource
          ? "Create a new playlist and copy selected videos into it (S)"
          : "Create a new playlist and move selected videos into it (S)",
        onClick: () => openSplitModal()
      }, [
        el("span", { innerHTML: ICONS.split }),
        isReadOnlySource ? "Copy → New" : "Split → New",
        el("span", { className: "kbd", textContent: "S" })
      ]),
      el("button", {
        className: "btn btn-danger",
        disabled: mutateSourceDisabled,
        title: isReadOnlySource
          ? "Cannot remove individual videos from another user's saved playlist"
          : "Remove selected videos from this playlist",
        onClick: () => openRemoveModal()
      }, [
        el("span", { innerHTML: ICONS.trash }),
        "Remove"
      ])
    ]);

    dom.actionBar.appendChild(el("div", { className: "selection-left" }, leftNodes));
    dom.actionBar.appendChild(actions);
  }

  function renderProgress() {
    if (!dom.progressSlot) return;
    dom.progressSlot.innerHTML = "";

    if (state.busyOp) {
      const pct =
        state.busyOp.total > 0
          ? Math.min(100, Math.round((state.busyOp.completed / state.busyOp.total) * 100))
          : 0;
      dom.progressSlot.appendChild(
        el("div", { className: "progress-banner" }, [
          el("div", { className: "progress-banner-row" }, [
            el("div", { className: "progress-label" }, [
              el("span", { className: "spinner" }),
              state.busyOp.label
            ]),
            el("span", {
              className: "progress-count",
              textContent: state.busyOp.indeterminate ? "Working…" : `${pct}%`
            })
          ]),
          el("div", { className: "progress-track" }, [
            el("div", {
              className: `progress-fill${state.busyOp.indeterminate ? " is-indeterminate" : ""}`,
              style: { width: `${pct}%` }
            })
          ])
        ])
      );
      return;
    }

    if (state.videosLoading && state.loadProgress) {
      const { loaded, total } = state.loadProgress;
      const hasTotal = typeof total === "number" && total > 0;
      const pct = hasTotal ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
      const countText = hasTotal ? `${loaded} / ${total} videos` : `${loaded} videos loaded…`;

      dom.progressSlot.appendChild(
        el("div", { className: "progress-banner" }, [
          el("div", { className: "progress-banner-row" }, [
            el("div", { className: "progress-label" }, [
              el("span", { className: "spinner" }),
              "Fetching entire playlist via InnerTube…"
            ]),
            el("span", { className: "progress-count", textContent: countText })
          ]),
          el("div", { className: "progress-track" }, [
            el("div", {
              className: `progress-fill${hasTotal ? "" : " is-indeterminate"}`,
              style: { width: `${pct}%` }
            })
          ])
        ])
      );
    }
  }

  function renderAlerts() {
    if (!dom.alertSlot) return;
    dom.alertSlot.innerHTML = "";
    if (!state.alertBanner) return;

    dom.alertSlot.appendChild(
      el("div", { className: `alert-banner is-${state.alertBanner.type}` }, [
        el("div", { className: "alert-text", textContent: state.alertBanner.message }),
        el("button", {
          className: "btn btn-ghost btn-icon btn-sm",
          innerHTML: ICONS.close,
          title: "Dismiss",
          onClick: () => {
            state.alertBanner = null;
            renderAlerts();
          }
        })
      ])
    );
  }

  function renderVirtualRows() {
    if (!dom.videoViewport || !dom.videoSpacer) return;
    const items = state.filteredVideos;

    if (items.length === 0) {
      dom.videoSpacer.style.height = "100%";
      dom.videoSpacer.innerHTML = "";

      if (state.videosLoading) {
        dom.videoSpacer.appendChild(
          el("div", { className: "empty-state" }, [
            el("span", { className: "spinner" }),
            el("div", { className: "empty-state-title", textContent: "Loading playlist…" }),
            el("div", {
              className: "empty-state-sub",
              textContent: "Fetching all pages directly so search and multi-select are instant."
            })
          ])
        );
      } else if (state.videos.length > 0) {
        dom.videoSpacer.appendChild(
          el("div", { className: "empty-state" }, [
            el("div", { className: "empty-state-title", textContent: "No videos match your filter" }),
            el("div", {
              className: "empty-state-sub",
              textContent: `Filtered out all ${state.videos.length} videos in this playlist.`
            }),
            el("button", {
              className: "btn btn-sm",
              textContent: "Clear filters",
              onClick: () => {
                state.videoSearch = "";
                state.onlyUnavailable = false;
                if (dom.videoSearch) dom.videoSearch.value = "";
                if (dom.videoSearchClear) dom.videoSearchClear.hidden = true;
                recomputeFilteredVideos({ resetScroll: true });
              }
            })
          ])
        );
      } else {
        const activePl = getActivePlaylist();
        if (activePl?.isSaved) {
          const detail = state.activeAlertMessage
            ? state.activeAlertMessage
            : activePl.videoCount > 0
              ? `This is a saved playlist${activePl.ownerName ? ` by ${activePl.ownerName}` : ""} (${activePl.videoCount} videos listed on YouTube), but YouTube did not return editable video rows for it.`
              : `This is a saved playlist${activePl.ownerName ? ` by ${activePl.ownerName}` : ""} from another channel (read-only).`;

          dom.videoSpacer.appendChild(
            el("div", { className: "empty-state" }, [
              el("span", { className: "badge-saved" }, [
                el("span", { innerHTML: ICONS.bookmark, style: { display: "inline-flex" } }),
                "Saved Playlist (Read-Only)"
              ]),
              el("div", { className: "empty-state-title", textContent: activePl.title }),
              el("div", { className: "empty-state-sub", textContent: detail }),
              el("div", { className: "empty-state-actions" }, [
                el("a", {
                  className: "btn",
                  href: `https://www.youtube.com/playlist?list=${encodeURIComponent(activePl.id)}`,
                  target: "_blank",
                  rel: "noopener noreferrer",
                  style: { textDecoration: "none" }
                }, [
                  el("span", { innerHTML: ICONS.external, style: { display: "inline-flex" } }),
                  "Open on YouTube"
                ]),
                el("button", {
                  className: "btn btn-danger",
                  disabled: Boolean(state.busyOp),
                  onClick: () => openUnsaveModal(activePl)
                }, [
                  el("span", { innerHTML: ICONS.trash, style: { display: "inline-flex" } }),
                  "Remove from library"
                ])
              ])
            ])
          );
        } else {
          const canDelete = canDeleteActivePlaylist(activePl);
          dom.videoSpacer.appendChild(
            el("div", { className: "empty-state" }, [
              el("div", { className: "empty-state-title", textContent: state.activeAlertMessage || "This playlist is empty" }),
              el("div", {
                className: "empty-state-sub",
                textContent: canDelete
                  ? "This playlist has 0 videos. You can safely delete it or pick another playlist."
                  : "Select another playlist from the sidebar to organize videos."
              }),
              canDelete
                ? el("div", { className: "empty-state-actions" }, [
                    el("button", {
                      className: "btn btn-danger",
                      disabled: Boolean(state.busyOp),
                      onClick: () => openDeletePlaylistModal(activePl)
                    }, [
                      el("span", { innerHTML: ICONS.trash, style: { display: "inline-flex" } }),
                      "Delete empty playlist"
                    ])
                  ])
                : null
            ])
          );
        }
      }
      return;
    }

    const totalHeight = items.length * ROW_HEIGHT;
    dom.videoSpacer.style.height = `${totalHeight}px`;

    const scrollTop = dom.videoViewport.scrollTop;
    const viewHeight = dom.videoViewport.clientHeight || 640;
    const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
    const endIdx = Math.min(items.length - 1, Math.ceil((scrollTop + viewHeight) / ROW_HEIGHT) + OVERSCAN);

    const frag = document.createDocumentFragment();

    for (let i = startIdx; i <= endIdx; i++) {
      const video = items[i];
      const isSelected = state.selectedUids.has(video.uid);
      const isFocused = i === state.focusedIdx;

      const row = el(
        "div",
        {
          className: `video-row${isSelected ? " is-selected" : ""}${isFocused ? " is-focused" : ""}${
            video.isPlayable ? "" : " is-unavailable"
          }`,
          style: { transform: `translateY(${i * ROW_HEIGHT}px)` },
          onClick: (e) => handleRowClick(i, e)
        },
        [
          el("div", { className: "row-check-wrap" }, [
            el("input", {
              type: "checkbox",
              className: "row-checkbox",
              checked: isSelected,
              tabIndex: -1,
              onClick: (e) => {
                e.stopPropagation();
                handleRowClick(i, e);
              }
            })
          ]),
          el("div", { className: "row-index", textContent: String(video.index) }),
          el("div", { className: "row-thumb-wrap" }, [
            el("img", {
              className: "row-thumb",
              src: video.thumbnail,
              alt: "",
              loading: "lazy",
              decoding: "async"
            })
          ]),
          el("div", { className: "row-info" }, [
            el("div", { className: "row-title-line" }, [
              el("span", { className: "row-title", textContent: video.title, title: video.title }),
              !video.isPlayable
                ? el("span", { className: "row-tag-unavail", textContent: "Unavailable" })
                : null
            ]),
            el("div", { className: "row-channel-line" }, [
              el("span", { className: "row-channel", textContent: video.channel || "Unknown channel" }),
              video.channel
                ? el("button", {
                    className: "row-channel-filter",
                    textContent: "filter",
                    title: `Filter by "${video.channel}"`,
                    onClick: (e) => {
                      e.stopPropagation();
                      state.videoSearch = video.channel;
                      dom.videoSearch.value = video.channel;
                      dom.videoSearchClear.hidden = false;
                      recomputeFilteredVideos({ resetScroll: true });
                    }
                  })
                : null
            ])
          ]),
          el("div", { className: "row-duration", textContent: video.duration || "—" }),
          el("a", {
            className: "row-open-link",
            href: `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`,
            target: "_blank",
            rel: "noopener noreferrer",
            title: "Open video in new tab",
            innerHTML: ICONS.external,
            onClick: (e) => e.stopPropagation()
          })
        ]
      );

      frag.appendChild(row);
    }

    dom.videoSpacer.innerHTML = "";
    dom.videoSpacer.appendChild(frag);
  }

  function renderFooterStatus() {
    if (!dom.footerStatus) return;
    if (state.videosLoading) {
      dom.footerStatus.textContent = "Loading…";
      return;
    }
    const total = state.videos.length;
    const shown = state.filteredVideos.length;
    dom.footerStatus.textContent =
      shown === total ? `${total} items` : `${shown} / ${total} items`;
  }

  // ---------------------------------------------------------------------------
  // Inner Modals (Move/Copy Picker, Split/Create, Remove Confirm)
  // ---------------------------------------------------------------------------

  function openPickerModal(mode) {
    if (state.busyOp || state.selectedUids.size === 0) return;
    state.modal = { type: mode, query: "", highlightIdx: 0 };
    renderModal();
  }

  function openSplitModal(prefillTitle = null) {
    if (state.busyOp || state.selectedUids.size === 0) return;
    const active = getActivePlaylist();
    const isReadOnly = Boolean(active?.isSaved);
    const chips = suggestPrefixes(active, state.playlists);

    let initialTitle = prefillTitle;
    if (initialTitle === null) {
      // Auto-suggest prefix based on current playlist (e.g. "folder" -> "folder/")
      if (active && !active.isWatchLater && !active.isLiked && !active.isSaved && chips.length > 0) {
        initialTitle = chips[0];
      } else {
        initialTitle = "";
      }
    }

    state.modal = {
      type: "split",
      title: initialTitle,
      privacy: "PRIVATE",
      removeFromSource: !isReadOnly,
      sourceReadOnly: isReadOnly
    };
    renderModal();
  }

  function openRenameModal(playlist) {
    if (state.busyOp || !canRenamePlaylist(playlist)) return;
    state.modal = {
      type: "rename",
      playlist,
      title: playlist.title
    };
    renderModal();
  }

  function openUnsaveModal(playlist) {
    if (state.busyOp || !playlist || !playlist.isSaved) return;
    state.modal = {
      type: "unsave",
      playlist
    };
    renderModal();
  }

  function openDeletePlaylistModal(playlist) {
    if (state.busyOp || !canDeleteActivePlaylist(playlist)) return;
    state.modal = {
      type: "deletePlaylist",
      playlist
    };
    renderModal();
  }

  function openRemoveModal() {
    if (state.busyOp || state.selectedUids.size === 0) return;
    const active = getActivePlaylist();
    if (active?.isSaved) return;
    state.modal = { type: "remove" };
    renderModal();
  }

  function closeModal() {
    state.modal = null;
    renderModal();
  }

  function getFilteredPickerPlaylists(query, mode) {
    const q = (query || "").trim().toLowerCase();
    return state.playlists
      .filter((p) => {
        if (p.isLiked || p.isSaved) return false;
        if (mode === "move" && p.id === state.activePlaylistId) return false;
        if (!q) return true;
        return p.title.toLowerCase().includes(q);
      })
      .slice()
      .sort((a, b) => {
        if (a.isWatchLater !== b.isWatchLater) return a.isWatchLater ? -1 : 1;
        return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
      });
  }

  function renderModal() {
    if (!dom.modalSlot) return;
    dom.modalSlot.innerHTML = "";
    if (!state.modal) return;

    const modal = state.modal;
    const count = state.selectedUids.size;
    const source = getActivePlaylist();

    const backdrop = el("div", {
      className: "modal-backdrop",
      onMousedown: (e) => {
        if (e.target === backdrop) closeModal();
      }
    });

    if (modal.type === "move" || modal.type === "copy") {
      const isMove = modal.type === "move";
      const listContainer = el("div", { className: "picker-list" });
      let currentMatches = [];

      function renderPickerList() {
        listContainer.innerHTML = "";
        currentMatches = getFilteredPickerPlaylists(modal.query, modal.type);
        if (modal.highlightIdx >= currentMatches.length) {
          modal.highlightIdx = Math.max(0, currentMatches.length - 1);
        }

        let highlightedBtn = null;
        if (currentMatches.length === 0) {
          listContainer.appendChild(
            el("div", {
              className: "empty-state-sub",
              style: { padding: "14px 10px", textAlign: "center" },
              textContent: "No matching playlists."
            })
          );
        } else {
          currentMatches.forEach((pl, idx) => {
            const parts = pl.title.split("/");
            const leaf = parts.pop();
            const prefix = parts.length > 0 ? parts.join("/") + "/" : "";

            const item = el(
              "button",
              {
                className: `picker-item${idx === modal.highlightIdx ? " is-highlighted" : ""}`,
                onMouseenter: () => {
                  modal.highlightIdx = idx;
                  const children = listContainer.querySelectorAll(".picker-item");
                  children.forEach((c, ci) => c.classList.toggle("is-highlighted", ci === idx));
                },
                onClick: () => executeMoveOrCopy(pl, { copyOnly: !isMove })
              },
              [
                el("span", { className: "picker-item-path" }, [
                  prefix ? el("span", { className: "picker-prefix", textContent: prefix }) : null,
                  el("span", { textContent: leaf })
                ]),
                pl.videoCount != null
                  ? el("span", { className: "pl-count", textContent: String(pl.videoCount) })
                  : null
              ]
            );
            if (idx === modal.highlightIdx) highlightedBtn = item;
            listContainer.appendChild(item);
          });
        }

        // Quick-create shortcut if user typed a new playlist name
        const trimmed = modal.query.trim();
        const exactExists = state.playlists.some(
          (p) => p.title.toLowerCase() === trimmed.toLowerCase()
        );
        if (trimmed && !exactExists) {
          listContainer.appendChild(
            el("div", { className: "picker-create-row" }, [
              el("button", {
                className: "picker-item",
                onClick: () => openSplitModal(trimmed)
              }, [
                el("span", {
                  style: { color: "var(--accent)", fontWeight: "600" },
                  textContent: `+ Create "${trimmed}" & ${isMove ? "Move" : "Copy"}…`
                })
              ])
            ])
          );
        }

        if (highlightedBtn) {
          highlightedBtn.scrollIntoView({ block: "nearest" });
        }
      }

      const ex = getDynamicPlaceholders(state.playlists);
      const searchInput = el("input", {
        type: "text",
        className: "input has-icon",
        placeholder: `Search destination playlist… (e.g. ${ex.nested})`,
        value: modal.query,
        onInput: (e) => {
          modal.query = e.target.value;
          modal.highlightIdx = 0;
          renderPickerList();
        },
        onKeydown: (e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (currentMatches.length > 0) {
              modal.highlightIdx = (modal.highlightIdx + 1) % currentMatches.length;
              renderPickerList();
            }
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (currentMatches.length > 0) {
              modal.highlightIdx = (modal.highlightIdx - 1 + currentMatches.length) % currentMatches.length;
              renderPickerList();
            }
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (currentMatches[modal.highlightIdx]) {
              executeMoveOrCopy(currentMatches[modal.highlightIdx], { copyOnly: !isMove });
            } else if (modal.query.trim()) {
              openSplitModal(modal.query.trim());
            }
          }
        }
      });

      renderPickerList();

      const card = el("div", { className: "modal-card" }, [
        el("div", { className: "modal-header" }, [
          el("span", {
            className: "modal-title",
            textContent: `${isMove ? "Move" : "Copy"} ${count} video${count === 1 ? "" : "s"} to playlist`
          }),
          el("button", {
            className: "btn btn-ghost btn-icon btn-sm",
            innerHTML: ICONS.close,
            onClick: closeModal
          })
        ]),
        el("div", { className: "modal-body" }, [
          el("div", { className: "input-wrap" }, [
            el("span", { className: "input-icon", innerHTML: ICONS.search }),
            searchInput
          ]),
          listContainer,
          isMove
            ? el("div", {
                className: "selection-sub",
                textContent:
                  "Safe Move: all videos are added and verified in the destination before removing from the source."
              })
            : null
        ]),
        el("div", { className: "modal-footer" }, [
          el("button", { className: "btn", textContent: "Cancel", onClick: closeModal })
        ])
      ]);

      backdrop.appendChild(card);
      dom.modalSlot.appendChild(backdrop);
      requestAnimationFrame(() => searchInput.focus());
      return;
    }

    if (modal.type === "split") {
      const chips = suggestPrefixes(source, state.playlists);
      const submitBtn = el("button", {
        className: "btn btn-primary",
        textContent: modal.removeFromSource
          ? `Create & Move (${count})`
          : `Create & Copy (${count})`,
        disabled: !modal.title.trim(),
        onClick: () =>
          executeSplitCreate({
            title: modal.title,
            privacyStatus: modal.privacy,
            removeFromSource: modal.removeFromSource
          })
      });

      const ex = getDynamicPlaceholders(state.playlists);
      const titleInput = el("input", {
        type: "text",
        className: "input",
        placeholder: `e.g. ${ex.nested}`,
        value: modal.title,
        onInput: (e) => {
          modal.title = e.target.value;
          submitBtn.disabled = !modal.title.trim();
        },
        onKeydown: (e) => {
          if (e.key === "Enter" && modal.title.trim()) {
            e.preventDefault();
            executeSplitCreate({
              title: modal.title,
              privacyStatus: modal.privacy,
              removeFromSource: modal.removeFromSource
            });
          }
        }
      });

      const privacySelect = el("select", {
        className: "toolbar-select",
        style: { width: "100%" },
        onChange: (e) => {
          modal.privacy = e.target.value;
        }
      }, [
        el("option", { value: "PRIVATE", textContent: "Private (only you)", selected: modal.privacy === "PRIVATE" }),
        el("option", { value: "UNLISTED", textContent: "Unlisted (anyone with link)", selected: modal.privacy === "UNLISTED" }),
        el("option", { value: "PUBLIC", textContent: "Public", selected: modal.privacy === "PUBLIC" })
      ]);

      const removeCheck = el("input", {
        type: "checkbox",
        checked: modal.removeFromSource,
        disabled: Boolean(modal.sourceReadOnly),
        onChange: (e) => {
          modal.removeFromSource = e.target.checked;
          submitBtn.textContent = modal.removeFromSource
            ? `Create & Move (${count})`
            : `Create & Copy (${count})`;
        }
      });

      const chipRow =
        chips.length > 0
          ? el("div", { className: "prefix-chips" }, [
              el("span", { className: "selection-sub", textContent: "Prefix:" }),
              ...chips.map((prefix) =>
                el("button", {
                  type: "button",
                  className: "prefix-chip",
                  textContent: prefix,
                  onClick: () => {
                    // Replace existing prefix or prepend to any typed tail cleanly
                    const currentTail = modal.title.includes("/")
                      ? modal.title.slice(modal.title.lastIndexOf("/") + 1)
                      : modal.title;
                    modal.title = prefix + currentTail;
                    titleInput.value = modal.title;
                    submitBtn.disabled = !modal.title.trim();
                    titleInput.focus();
                    titleInput.setSelectionRange(modal.title.length, modal.title.length);
                  }
                })
              ),
              el("button", {
                type: "button",
                className: "prefix-chip",
                textContent: "clear",
                onClick: () => {
                  modal.title = "";
                  titleInput.value = "";
                  submitBtn.disabled = true;
                  titleInput.focus();
                }
              })
            ])
          : null;

      const card = el("div", { className: "modal-card" }, [
        el("div", { className: "modal-header" }, [
          el("span", { className: "modal-title", textContent: "Split into New Playlist" }),
          el("button", {
            className: "btn btn-ghost btn-icon btn-sm",
            innerHTML: ICONS.close,
            onClick: closeModal
          })
        ]),
        el("div", { className: "modal-body" }, [
          el("div", {}, [
            el("label", { className: "field-label", textContent: "New playlist name" }),
            titleInput,
            chipRow
          ]),
          el("div", {}, [
            el("label", { className: "field-label", textContent: "Privacy" }),
            privacySelect
          ]),
          el("label", { className: "checkbox-row" }, [
            removeCheck,
            modal.sourceReadOnly
              ? `Copy only ("${source?.title || "source"}" is a read-only saved playlist)`
              : `Remove ${count} video${count === 1 ? "" : "s"} from "${source?.title || "source"}" after verified add`
          ])
        ]),
        el("div", { className: "modal-footer" }, [
          el("button", { className: "btn", textContent: "Cancel", onClick: closeModal }),
          submitBtn
        ])
      ]);

      backdrop.appendChild(card);
      dom.modalSlot.appendChild(backdrop);
      requestAnimationFrame(() => {
        titleInput.focus();
        titleInput.setSelectionRange(modal.title.length, modal.title.length);
      });
      return;
    }

    if (modal.type === "remove") {
      const confirmBtn = el("button", {
        className: "btn btn-danger-solid",
        textContent: `Remove ${count} video${count === 1 ? "" : "s"}`,
        onClick: executeRemoveSelected
      });

      const card = el("div", { className: "modal-card" }, [
        el("div", { className: "modal-header" }, [
          el("span", { className: "modal-title", textContent: "Confirm Removal" }),
          el("button", {
            className: "btn btn-ghost btn-icon btn-sm",
            innerHTML: ICONS.close,
            onClick: closeModal
          })
        ]),
        el("div", { className: "modal-body" }, [
          el("div", {
            textContent: `Remove ${count} selected video${count === 1 ? "" : "s"} from "${source?.title || "this playlist"}"?`
          }),
          el("div", {
            className: "selection-sub",
            textContent: "This edits your YouTube playlist immediately in batches and cannot be undone automatically."
          })
        ]),
        el("div", { className: "modal-footer" }, [
          el("button", { className: "btn", textContent: "Cancel", onClick: closeModal }),
          confirmBtn
        ])
      ]);

      backdrop.appendChild(card);
      dom.modalSlot.appendChild(backdrop);
      requestAnimationFrame(() => confirmBtn.focus());
      return;
    }

    if (modal.type === "rename" && modal.playlist) {
      const targetPl = modal.playlist;
      // Auto-populate folder prefix chips from existing wrapping playlists
      const existingPrefixes = suggestPrefixes(null, state.playlists.filter((p) => !p.isSaved));
      const ex = getDynamicPlaceholders(state.playlists);

      const saveBtn = el("button", {
        className: "btn btn-primary",
        textContent: "Rename",
        disabled: !modal.title.trim() || modal.title.trim() === targetPl.title,
        onClick: () => executeRenamePlaylist(targetPl, modal.title)
      });

      const titleInput = el("input", {
        type: "text",
        className: "input",
        placeholder: `e.g. ${ex.nested}`,
        value: modal.title,
        onInput: (e) => {
          modal.title = e.target.value;
          const t = modal.title.trim();
          saveBtn.disabled = !t || t === targetPl.title;
        },
        onKeydown: (e) => {
          if (e.key === "Enter" && modal.title.trim() && modal.title.trim() !== targetPl.title) {
            e.preventDefault();
            executeRenamePlaylist(targetPl, modal.title);
          }
        }
      });

      const chipRow =
        existingPrefixes.length > 0
          ? el("div", { className: "prefix-chips" }, [
              el("span", { className: "selection-sub", textContent: "Move under folder:" }),
              ...existingPrefixes.map((prefix) =>
                el("button", {
                  type: "button",
                  className: "prefix-chip",
                  textContent: prefix,
                  onClick: () => {
                    // Prepend or swap prefix while keeping the leaf playlist name intact
                    const tail = modal.title.includes("/")
                      ? modal.title.slice(modal.title.lastIndexOf("/") + 1)
                      : modal.title;
                    modal.title = prefix + tail;
                    titleInput.value = modal.title;
                    const t = modal.title.trim();
                    saveBtn.disabled = !t || t === targetPl.title;
                    titleInput.focus();
                    titleInput.setSelectionRange(modal.title.length, modal.title.length);
                  }
                })
              )
            ])
          : null;

      const card = el("div", { className: "modal-card" }, [
        el("div", { className: "modal-header" }, [
          el("span", { className: "modal-title", textContent: "Rename Playlist" }),
          el("button", {
            className: "btn btn-ghost btn-icon btn-sm",
            innerHTML: ICONS.close,
            onClick: closeModal
          })
        ]),
        el("div", { className: "modal-body" }, [
          el("div", {}, [
            el("label", { className: "field-label", textContent: "Playlist name (use / to group into folders)" }),
            titleInput,
            chipRow
          ])
        ]),
        el("div", { className: "modal-footer" }, [
          el("button", { className: "btn", textContent: "Cancel", onClick: closeModal }),
          saveBtn
        ])
      ]);

      backdrop.appendChild(card);
      dom.modalSlot.appendChild(backdrop);
      requestAnimationFrame(() => {
        titleInput.focus();
        titleInput.select();
      });
      return;
    }

    if (modal.type === "unsave" && modal.playlist) {
      const targetPl = modal.playlist;
      const confirmBtn = el("button", {
        className: "btn btn-danger-solid",
        textContent: "Remove from library",
        onClick: () => executeRemoveSavedPlaylist(targetPl)
      });

      const card = el("div", { className: "modal-card" }, [
        el("div", { className: "modal-header" }, [
          el("span", { className: "modal-title", textContent: "Remove Saved Playlist" }),
          el("button", {
            className: "btn btn-ghost btn-icon btn-sm",
            innerHTML: ICONS.close,
            onClick: closeModal
          })
        ]),
        el("div", { className: "modal-body" }, [
          el("div", {
            textContent: `Remove "${targetPl.title}" from your saved YouTube playlists?`
          }),
          el("div", {
            className: "selection-sub",
            textContent: "This only un-saves the playlist from your library; the original creator's playlist is untouched."
          })
        ]),
        el("div", { className: "modal-footer" }, [
          el("button", { className: "btn", textContent: "Cancel", onClick: closeModal }),
          confirmBtn
        ])
      ]);

      backdrop.appendChild(card);
      dom.modalSlot.appendChild(backdrop);
      requestAnimationFrame(() => confirmBtn.focus());
      return;
    }

    if (modal.type === "deletePlaylist" && modal.playlist) {
      const targetPl = modal.playlist;
      const confirmBtn = el("button", {
        className: "btn btn-danger-solid",
        textContent: "Delete playlist",
        onClick: () => executeDeletePlaylist(targetPl)
      });

      const card = el("div", { className: "modal-card" }, [
        el("div", { className: "modal-header" }, [
          el("span", { className: "modal-title", textContent: "Delete Empty Playlist" }),
          el("button", {
            className: "btn btn-ghost btn-icon btn-sm",
            innerHTML: ICONS.close,
            onClick: closeModal
          })
        ]),
        el("div", { className: "modal-body" }, [
          el("div", {
            textContent: `Permanently delete empty playlist "${targetPl.title}"?`
          }),
          el("div", {
            className: "selection-sub",
            textContent: "This playlist has 0 videos. Deleting removes it permanently from your YouTube account."
          })
        ]),
        el("div", { className: "modal-footer" }, [
          el("button", { className: "btn", textContent: "Cancel", onClick: closeModal }),
          confirmBtn
        ])
      ]);

      backdrop.appendChild(card);
      dom.modalSlot.appendChild(backdrop);
      requestAnimationFrame(() => confirmBtn.focus());
    }
  }

  // ---------------------------------------------------------------------------
  // Toasts
  // ---------------------------------------------------------------------------

  function showToast(message, { type = "success", actionLabel = null, onAction = null, durationMs = 5500 } = {}) {
    const id = toastSeq++;
    toasts.push({ id, message, type, actionLabel, onAction });
    renderToasts();
    setTimeout(() => {
      toasts = toasts.filter((t) => t.id !== id);
      renderToasts();
    }, durationMs);
  }

  function renderToasts() {
    if (!dom.toastContainer) return;
    dom.toastContainer.innerHTML = "";
    for (const t of toasts) {
      dom.toastContainer.appendChild(
        el("div", { className: `toast is-${t.type}` }, [
          el("span", { textContent: t.message }),
          t.actionLabel
            ? el("button", {
                className: "toast-action",
                textContent: t.actionLabel,
                onClick: () => {
                  toasts = toasts.filter((x) => x.id !== t.id);
                  renderToasts();
                  if (t.onAction) t.onAction();
                }
              })
            : null
        ])
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Keyboard Shortcuts & YouTube Hotkey Isolation
  // ---------------------------------------------------------------------------

  function isTypingTarget(event) {
    const path = event.composedPath ? event.composedPath() : [event.target];
    for (const node of path) {
      if (!node || !node.tagName) continue;
      const tag = node.tagName.toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || node.isContentEditable) {
        return true;
      }
    }
    return false;
  }

  window.addEventListener(
    "keydown",
    (e) => {
      if (!state.isOpen) return;

      // Prevent YouTube's underlying global hotkeys (Space, k, j, l, f, m, /) from firing
      // while still letting browser-level shortcuts (Cmd+R, Cmd+W, Cmd+L, etc.) work naturally.
      const isMod = e.metaKey || e.ctrlKey;
      const typing = isTypingTarget(e);

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (state.modal) {
          closeModal();
        } else if (typing) {
          const active = shadowRoot?.activeElement;
          if (active && typeof active.blur === "function") active.blur();
          dom.videoViewport?.focus();
        } else if (!state.busyOp) {
          closeOverlay();
        }
        return;
      }

      // Stop non-modifier keys from leaking into YouTube's player
      if (!isMod && !e.altKey) {
        e.stopImmediatePropagation();
      }

      // If an inner modal is open, let the modal handle its own keys
      if (state.modal) {
        return;
      }

      // Cmd/Ctrl + A: select / deselect all visible items (when not typing in a text field)
      if (isMod && e.key.toLowerCase() === "a" && !typing) {
        e.preventDefault();
        e.stopImmediatePropagation();
        toggleSelectAllVisible();
        return;
      }

      if (typing) return;

      // "/" focuses video search
      if (e.key === "/") {
        e.preventDefault();
        dom.videoSearch?.focus();
        dom.videoSearch?.select();
        return;
      }

      // Navigation: Down / j, Up / k
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        if (state.filteredVideos.length === 0) return;
        const nextIdx = Math.min(state.filteredVideos.length - 1, state.focusedIdx + 1);
        if (e.shiftKey) {
          const item = state.filteredVideos[nextIdx];
          if (item) state.selectedUids.add(item.uid);
          if (state.focusedIdx >= 0 && state.filteredVideos[state.focusedIdx]) {
            state.selectedUids.add(state.filteredVideos[state.focusedIdx].uid);
          }
          renderActionBar();
        }
        state.focusedIdx = nextIdx;
        ensureFocusedRowVisible();
        renderVirtualRows();
        return;
      }

      if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        if (state.filteredVideos.length === 0) return;
        const prevIdx = Math.max(0, state.focusedIdx <= 0 ? 0 : state.focusedIdx - 1);
        if (e.shiftKey) {
          const item = state.filteredVideos[prevIdx];
          if (item) state.selectedUids.add(item.uid);
          if (state.focusedIdx >= 0 && state.filteredVideos[state.focusedIdx]) {
            state.selectedUids.add(state.filteredVideos[state.focusedIdx].uid);
          }
          renderActionBar();
        }
        state.focusedIdx = prevIdx;
        ensureFocusedRowVisible();
        renderVirtualRows();
        return;
      }

      // Space or x toggles focused row selection
      if (e.key === " " || e.key === "x") {
        e.preventDefault();
        if (state.filteredVideos.length === 0) return;
        const idx = state.focusedIdx >= 0 ? state.focusedIdx : 0;
        handleRowClick(idx, { shiftKey: e.shiftKey });
        return;
      }

      // "R" renames active owned playlist
      if (e.key.toLowerCase() === "r" && !state.busyOp) {
        const active = getActivePlaylist();
        if (canRenamePlaylist(active)) {
          e.preventDefault();
          openRenameModal(active);
          return;
        }
      }

      // One-key triage actions when selection > 0
      if (state.selectedUids.size > 0 && !state.busyOp) {
        const lower = e.key.toLowerCase();
        const isReadOnly = Boolean(getActivePlaylist()?.isSaved);
        if (lower === "m" && !isReadOnly) {
          e.preventDefault();
          openPickerModal("move");
        } else if (lower === "c") {
          e.preventDefault();
          openPickerModal("copy");
        } else if (lower === "s") {
          e.preventDefault();
          openSplitModal();
        } else if ((e.key === "Delete" || e.key === "Backspace") && !isReadOnly) {
          e.preventDefault();
          openRemoveModal();
        }
      }
    },
    true
  );

  // Also block keyup/keypress from reaching YouTube while overlay is open
  for (const evtName of ["keyup", "keypress"]) {
    window.addEventListener(
      evtName,
      (e) => {
        if (!state.isOpen) return;
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          e.stopImmediatePropagation();
        }
      },
      true
    );
  }

  // ---------------------------------------------------------------------------
  // YouTube Top Bar Button Injection
  // ---------------------------------------------------------------------------

  const TOPBAR_BTN_ID = "tubing-topbar-trigger";

  function styleTopbarButton(btn) {
    const isDark = document.documentElement.hasAttribute("dark");
    btn.style.cssText = [
      "display:inline-flex",
      "align-items:center",
      "gap:6px",
      "height:34px",
      "padding:0 12px",
      "margin-right:8px",
      "border-radius:18px",
      `border:1px solid ${isDark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.14)"}`,
      `background:${isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)"}`,
      `color:${isDark ? "#f1f1f1" : "#0f0f0f"}`,
      "font-family:Roboto,Arial,sans-serif",
      "font-size:13px",
      "font-weight:500",
      "cursor:pointer",
      "line-height:1",
      "flex-shrink:0",
      "transition:background 0.12s ease"
    ].join(";");
  }

  function injectTopbarButton() {
    if (document.getElementById(TOPBAR_BTN_ID)) return;
    const container =
      document.querySelector("ytd-masthead #end #buttons") ||
      document.querySelector("#masthead #end #buttons");
    if (!container) return;

    const btn = document.createElement("button");
    btn.id = TOPBAR_BTN_ID;
    btn.type = "button";
    btn.title = "Open Tubing Playlist Organizer";
    btn.innerHTML = `<span style="display:inline-flex;color:#ff3b3f;">${ICONS.logo}</span><span>Tubing</span>`;
    styleTopbarButton(btn);

    btn.addEventListener("mouseenter", () => {
      const isDark = document.documentElement.hasAttribute("dark");
      btn.style.background = isDark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.1)";
    });
    btn.addEventListener("mouseleave", () => {
      const isDark = document.documentElement.hasAttribute("dark");
      btn.style.background = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";
    });
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleOverlay();
    });

    container.prepend(btn);
  }

  // Observe YouTube SPA masthead & dark-mode attribute changes cleanly
  let lastAppliedDark = null;
  let injectScheduled = false;

  function scheduleInjectTopbarButton() {
    if (injectScheduled) return;
    injectScheduled = true;
    requestAnimationFrame(() => {
      injectScheduled = false;
      const existing = document.getElementById(TOPBAR_BTN_ID);
      if (!existing) {
        injectTopbarButton();
        lastAppliedDark = document.documentElement.hasAttribute("dark");
      }
    });
  }

  injectTopbarButton();
  lastAppliedDark = document.documentElement.hasAttribute("dark");

  window.addEventListener("yt-navigate-finish", scheduleInjectTopbarButton);
  window.addEventListener("resize", () => {
    if (state.isOpen) renderVirtualRows();
  });

  // Watch html[dark] attribute for theme changes
  const themeObserver = new MutationObserver(() => {
    const isDark = document.documentElement.hasAttribute("dark");
    if (isDark === lastAppliedDark) return;
    lastAppliedDark = isDark;
    const existing = document.getElementById(TOPBAR_BTN_ID);
    if (existing) styleTopbarButton(existing);
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["dark"]
  });

  // Watch for masthead insertion/re-render (throttled via rAF and only acts when button is missing)
  const mastheadObserver = new MutationObserver(() => {
    if (!document.getElementById(TOPBAR_BTN_ID)) {
      scheduleInjectTopbarButton();
    }
  });
  if (document.body) {
    mastheadObserver.observe(document.body, { childList: true, subtree: true });
  }

  // Listen for toolbar extension icon click via background.js
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg && msg.type === "TUBING_TOGGLE") {
        toggleOverlay();
        sendResponse({ ok: true, isOpen: state.isOpen });
      }
    });
  }
})();
