// Tubing InnerTube API Client (runs in MAIN world on https://www.youtube.com/*)
// Extracts ytcfg + SAPISIDHASH, talks directly to /youtubei/v1/, and serves RPC requests
// from the ISOLATED-world UI script via window.postMessage.

(function () {
  "use strict";

  const IS_BROWSER = typeof window !== "undefined" && typeof document !== "undefined";
  if (IS_BROWSER && window.__TUBING_INNERTUBE_LOADED__) {
    return;
  }
  if (IS_BROWSER) {
    window.__TUBING_INNERTUBE_LOADED__ = true;
  }

  const ORIGIN = "https://www.youtube.com";
  const BATCH_SIZE = 30;
  const BATCH_DELAY_MS = 250;
  const PAGE_DELAY_MS = 60;
  const MAX_PLAYLIST_LIST_PAGES = 30;
  const MAX_VIDEO_PAGES = 200; // Supports up to ~20,000 videos per playlist

  const MSG_REQ = "TUBING_RPC_REQ";
  const MSG_RES = "TUBING_RPC_RES";
  const MSG_PROGRESS = "TUBING_RPC_PROGRESS";
  const MSG_ABORT = "TUBING_RPC_ABORT";

  // Active AbortControllers keyed by requestId
  const activeControllers = new Map();

  // ---------------------------------------------------------------------------
  // Low-level utilities
  // ---------------------------------------------------------------------------

  function sleep(ms, signal) {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException("Operation aborted", "AbortError"));
        return;
      }
      const timer = setTimeout(() => {
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      function onAbort() {
        clearTimeout(timer);
        reject(new DOMException("Operation aborted", "AbortError"));
      }
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  function getCookie(name) {
    const raw = document.cookie || "";
    if (!raw) return null;
    const parts = raw.split("; ");
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const eq = part.indexOf("=");
      if (eq === -1) continue;
      if (part.slice(0, eq) === name) {
        return part.slice(eq + 1);
      }
    }
    return null;
  }

  async function sha1Hex(input) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-1", encoded);
    const bytes = new Uint8Array(digest);
    let hex = "";
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, "0");
    }
    return hex;
  }

  async function buildAuthorizationHeader(origin = ORIGIN) {
    const sapisid = getCookie("SAPISID");
    const sapisid3p = getCookie("__Secure-3PAPISID");
    const sapisid1p = getCookie("__Secure-1PAPISID");
    const primary = sapisid || sapisid3p || sapisid1p;

    if (!primary) {
      throw new Error("Not signed in to YouTube (SAPISID cookie missing).");
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const mainHash = await sha1Hex(`${timestamp} ${primary} ${origin}`);
    const tokens = [`SAPISIDHASH ${timestamp}_${mainHash}`];

    if (sapisid1p) {
      const hash1p = await sha1Hex(`${timestamp} ${sapisid1p} ${origin}`);
      tokens.push(`SAPISID1PHASH ${timestamp}_${hash1p}`);
    }
    if (sapisid3p) {
      const hash3p = await sha1Hex(`${timestamp} ${sapisid3p} ${origin}`);
      tokens.push(`SAPISID3PHASH ${timestamp}_${hash3p}`);
    }

    return tokens.join(" ");
  }

  function getYtCfgValue(key) {
    const ytcfg = window.ytcfg;
    if (!ytcfg) return undefined;
    if (typeof ytcfg.get === "function") {
      return ytcfg.get(key);
    }
    if (ytcfg.data_ && key in ytcfg.data_) {
      return ytcfg.data_[key];
    }
    return undefined;
  }

  function getSessionConfig() {
    const apiKey = getYtCfgValue("INNERTUBE_API_KEY");
    const rawContext = getYtCfgValue("INNERTUBE_CONTEXT");
    if (!apiKey || !rawContext) {
      throw new Error("YouTube configuration (window.ytcfg) is not ready yet. Reload the page and try again.");
    }

    const context = JSON.parse(JSON.stringify(rawContext));
    if (context.clickTracking) {
      delete context.clickTracking;
    }

    const sessionIndex = getYtCfgValue("SESSION_INDEX");
    const delegatedSessionId = getYtCfgValue("DELEGATED_SESSION_ID");
    const visitorData = getYtCfgValue("VISITOR_DATA") || context?.client?.visitorData;
    const clientName = getYtCfgValue("INNERTUBE_CONTEXT_CLIENT_NAME");
    const clientVersion = getYtCfgValue("INNERTUBE_CONTEXT_CLIENT_VERSION") || context?.client?.clientVersion;

    return {
      apiKey,
      context,
      sessionIndex: sessionIndex != null ? String(sessionIndex) : "0",
      delegatedSessionId: delegatedSessionId ? String(delegatedSessionId) : null,
      visitorData: visitorData ? String(visitorData) : null,
      clientName: clientName != null ? String(clientName) : null,
      clientVersion: clientVersion ? String(clientVersion) : null,
      loggedIn: Boolean(getYtCfgValue("LOGGED_IN") || getCookie("SAPISID") || getCookie("__Secure-3PAPISID"))
    };
  }

  async function innerTubePost(endpoint, payload, { signal, retries = 2 } = {}) {
    const cfg = getSessionConfig();
    const authHeader = await buildAuthorizationHeader(ORIGIN);

    const headers = {
      "Content-Type": "application/json",
      "Authorization": authHeader,
      "X-Origin": ORIGIN,
      "X-Goog-AuthUser": cfg.sessionIndex
    };
    if (cfg.delegatedSessionId) {
      headers["X-Goog-PageId"] = cfg.delegatedSessionId;
    }
    if (cfg.visitorData) {
      headers["X-Goog-Visitor-Id"] = cfg.visitorData;
    }
    if (cfg.clientName) {
      headers["X-Youtube-Client-Name"] = cfg.clientName;
    }
    if (cfg.clientVersion) {
      headers["X-Youtube-Client-Version"] = cfg.clientVersion;
    }

    const url = `${ORIGIN}/youtubei/v1/${endpoint}?key=${encodeURIComponent(cfg.apiKey)}&prettyPrint=false`;
    const body = JSON.stringify({
      context: cfg.context,
      ...payload
    });

    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (signal?.aborted) {
        throw new DOMException("Operation aborted", "AbortError");
      }

      try {
        const res = await fetch(url, {
          method: "POST",
          credentials: "include",
          headers,
          body,
          signal
        });

        if (res.ok) {
          return await res.json();
        }

        let errText = "";
        try {
          errText = await res.text();
        } catch (_) {}

        const retryable = res.status === 429 || (res.status >= 500 && res.status < 600);
        const err = new Error(`InnerTube ${endpoint} failed (HTTP ${res.status})${errText ? ": " + errText.slice(0, 180) : ""}`);
        err.status = res.status;

        if (!retryable || attempt === retries) {
          throw err;
        }
        lastErr = err;
      } catch (err) {
        if (err?.name === "AbortError") throw err;
        lastErr = err;
        if (attempt === retries) throw err;
      }

      const backoffMs = 700 * Math.pow(2, attempt);
      await sleep(backoffMs, signal);
    }

    throw lastErr || new Error(`InnerTube ${endpoint} failed`);
  }

  // ---------------------------------------------------------------------------
  // Response Parsers (pure helpers — resilient to legacy & ViewModel renderers)
  // ---------------------------------------------------------------------------

  function extractText(node) {
    if (!node) return "";
    if (typeof node === "string") return node;
    if (typeof node.simpleText === "string") return node.simpleText;
    if (typeof node.content === "string") return node.content;
    if (Array.isArray(node.runs)) {
      return node.runs.map((r) => (r && typeof r.text === "string" ? r.text : "")).join("");
    }
    return "";
  }

  function parseCount(text) {
    if (typeof text === "number" && Number.isFinite(text)) return text;
    if (!text || typeof text !== "string") return null;
    const cleaned = text.trim();
    if (!cleaned) return null;
    if (/^no\s+videos?$/i.test(cleaned)) return 0;

    // Match integer with optional separators (e.g. "1,234 videos", "42 vídeos", "1 234")
    const match = cleaned.match(/(\d[\d,.\s]*)/);
    if (!match) return null;
    const numStr = match[1].replace(/[,.\s]/g, "");
    const n = parseInt(numStr, 10);
    return Number.isFinite(n) ? n : null;
  }

  function parseDurationSeconds(durationStr) {
    if (!durationStr || typeof durationStr !== "string") return 0;
    const parts = durationStr.trim().split(":").map((p) => parseInt(p, 10));
    if (parts.some((n) => !Number.isFinite(n))) return 0;
    let total = 0;
    for (let i = 0; i < parts.length; i++) {
      total = total * 60 + parts[i];
    }
    return total;
  }

  function pickThumbnail(thumbnails, fallbackVideoId) {
    if (Array.isArray(thumbnails) && thumbnails.length > 0) {
      // Prefer a compact crisp thumbnail (~168-336px wide) to keep scrolling fast
      const sorted = thumbnails
        .filter((t) => t && typeof t.url === "string")
        .slice()
        .sort((a, b) => (a.width || 0) - (b.width || 0));
      const ideal = sorted.find((t) => (t.width || 0) >= 160) || sorted[0];
      if (ideal) return ideal.url;
    }
    if (fallbackVideoId) {
      return `https://i.ytimg.com/vi/${fallbackVideoId}/mqdefault.jpg`;
    }
    return "";
  }

  function walkObjects(root, visitor) {
    const stack = [root];
    while (stack.length > 0) {
      const curr = stack.pop();
      if (!curr || typeof curr !== "object") continue;
      if (Array.isArray(curr)) {
        for (let i = curr.length - 1; i >= 0; i--) {
          stack.push(curr[i]);
        }
        continue;
      }
      const skipChildren = visitor(curr) === false;
      if (skipChildren) continue;
      const keys = Object.keys(curr);
      for (let i = keys.length - 1; i >= 0; i--) {
        const val = curr[keys[i]];
        if (val && typeof val === "object") {
          stack.push(val);
        }
      }
    }
  }

  function normalizePrivacy(str) {
    if (!str || typeof str !== "string") return null;
    const upper = str.toUpperCase();
    if (upper.includes("PRIVATE")) return "PRIVATE";
    if (upper.includes("UNLISTED")) return "UNLISTED";
    if (upper.includes("PUBLIC")) return "PUBLIC";
    return null;
  }

  function isLikelyPlaylistId(str) {
    if (!str || typeof str !== "string") return false;
    return (
      str === "WL" ||
      str === "LL" ||
      str.startsWith("PL") ||
      str.startsWith("FL") ||
      str.startsWith("OLAK") ||
      str.startsWith("RD") ||
      str.startsWith("UU")
    );
  }

  function extractUnsaveCommand(root, targetPlaylistId = null) {
    let found = null;
    walkObjects(root, (obj) => {
      if (found) return false;

      // Native likeEndpoint with status INDIFFERENT un-saves another user's playlist from library
      const le = obj.likeEndpoint;
      if (le && le.status === "INDIFFERENT" && le.target && le.target.playlistId) {
        if (!targetPlaylistId || le.target.playlistId === targetPlaylistId) {
          found = {
            kind: "like_removelike",
            target: le.target,
            params: le.params || null
          };
          return false;
        }
      }

      // Menu item explicitly mentioning "remove" + "library" or "saved"
      const listItem = obj.listItemViewModel || obj.menuServiceItemRenderer;
      if (listItem) {
        const label = (
          extractText(listItem.title) ||
          extractText(listItem.text) ||
          ""
        ).toLowerCase();
        if (label.includes("remove") && (label.includes("library") || label.includes("saved"))) {
          let innerLike = null;
          let innerFeedback = null;
          walkObjects(listItem, (sub) => {
            if (sub.likeEndpoint && sub.likeEndpoint.target?.playlistId) {
              innerLike = {
                kind: "like_removelike",
                target: sub.likeEndpoint.target,
                params: sub.likeEndpoint.params || null
              };
              return false;
            }
            if (sub.feedbackEndpoint && sub.feedbackEndpoint.feedbackToken) {
              innerFeedback = {
                kind: "feedback",
                feedbackToken: sub.feedbackEndpoint.feedbackToken
              };
              return false;
            }
            return true;
          });
          if (innerLike || innerFeedback) {
            found = innerLike || innerFeedback;
            return false;
          }
        }
      }

      return true;
    });
    return found;
  }

  function extractPlaylistFromLockup(lockup) {
    if (!lockup || typeof lockup !== "object") return null;

    // Scan lockup for explicit browseEndpoint (VL...) and watchEndpoint.playlistId
    let explicitBrowseId = null;
    let watchPlaylistId = null;
    let ownerChannelFromLink = null;
    walkObjects(lockup, (obj) => {
      if (obj.browseEndpoint && typeof obj.browseEndpoint.browseId === "string") {
        const bid = obj.browseEndpoint.browseId;
        if (bid.startsWith("VL") && !explicitBrowseId) {
          explicitBrowseId = bid;
        } else if (bid.startsWith("UC") && !ownerChannelFromLink) {
          ownerChannelFromLink = bid;
        }
      }
      if (obj.watchEndpoint && typeof obj.watchEndpoint.playlistId === "string" && !watchPlaylistId) {
        watchPlaylistId = obj.watchEndpoint.playlistId;
      }
      return true;
    });

    const rawContentId = typeof lockup.contentId === "string" ? lockup.contentId : null;
    const strippedContentId = rawContentId?.startsWith("VL") ? rawContentId.slice(2) : rawContentId;
    const strippedBrowseId = explicitBrowseId?.startsWith("VL") ? explicitBrowseId.slice(2) : null;

    // Prefer an authentic playlist ID (PL.../WL/LL/etc.) over a potentially non-playlist contentId
    let id = null;
    if (strippedBrowseId && isLikelyPlaylistId(strippedBrowseId)) {
      id = strippedBrowseId;
    } else if (watchPlaylistId && isLikelyPlaylistId(watchPlaylistId)) {
      id = watchPlaylistId;
    } else if (strippedContentId && isLikelyPlaylistId(strippedContentId)) {
      id = strippedContentId;
    } else {
      id = strippedBrowseId || watchPlaylistId || strippedContentId;
    }

    const isPlaylistType =
      lockup.contentType === "LOCKUP_CONTENT_TYPE_PLAYLIST" ||
      (id && isLikelyPlaylistId(id));

    if (!id || !isPlaylistType) return null;

    const metaVm = lockup.metadata?.lockupMetadataViewModel;
    const title = extractText(metaVm?.title).trim();
    if (!title) return null;

    let videoCount = null;
    let privacy = null;
    let ownerName = "";
    let subtitle = "";

    // Check thumbnail overlay badge for count (e.g. "42 videos")
    const thumbVm =
      lockup.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel ||
      lockup.contentImage?.thumbnailViewModel;
    const overlays = thumbVm?.overlays || [];
    for (const ov of overlays) {
      const badges = ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges || [];
      for (const b of badges) {
        const txt = b?.thumbnailBadgeViewModel?.text;
        if (txt) {
          const parsed = parseCount(txt);
          if (parsed !== null) videoCount = parsed;
        }
      }
    }

    // Check metadata rows for privacy / owner channel / subtitle / video count
    const rows = metaVm?.metadata?.contentMetadataViewModel?.metadataRows || [];
    const rowTexts = [];
    for (const row of rows) {
      const parts = row?.metadataParts || [];
      for (const part of parts) {
        const t = extractText(part?.text).trim();
        if (!t) continue;
        rowTexts.push(t);
        const p = normalizePrivacy(t);
        if (p && !privacy) {
          privacy = p;
        }
        // Detect external channel link inside metadata part (strong signal of saved playlist)
        const runs = part?.text?.commandRuns || [];
        const hasChannelLink = runs.some((r) => {
          const bid = r?.onTap?.innertubeCommand?.browseEndpoint?.browseId || "";
          const canonical = r?.onTap?.innertubeCommand?.browseEndpoint?.canonicalBaseUrl || "";
          return bid.startsWith("UC") || canonical.startsWith("/@") || canonical.startsWith("/channel/");
        });
        if (hasChannelLink && !ownerName) {
          ownerName = t.split("·")[0].trim();
        }
        if (videoCount === null && /video/i.test(t)) {
          const parsed = parseCount(t);
          if (parsed !== null) videoCount = parsed;
        }
      }
    }
    subtitle = rowTexts.join(" · ");

    const sources = thumbVm?.image?.sources || [];
    const thumbnail = pickThumbnail(sources, null);
    const unsaveCommand = extractUnsaveCommand(lockup, id);
    const isSavedHint = Boolean(
      id !== "WL" &&
      id !== "LL" &&
      (ownerName || ownerChannelFromLink || unsaveCommand)
    );

    return {
      id,
      browseId: explicitBrowseId || (id.startsWith("VL") ? id : `VL${id}`),
      title,
      videoCount,
      privacy,
      ownerName,
      subtitle,
      thumbnail,
      unsaveCommand,
      isWatchLater: id === "WL",
      isLiked: id === "LL",
      isSaved: isSavedHint
    };
  }

  function extractPlaylistsFromBrowseResponse(data) {
    const found = [];
    const seen = new Set();

    function add(pl) {
      if (!pl || !pl.id || !pl.title || seen.has(pl.id)) return;
      seen.add(pl.id);
      found.push(pl);
    }

    walkObjects(data, (obj) => {
      if (obj.lockupViewModel) {
        const pl = extractPlaylistFromLockup(obj.lockupViewModel);
        if (pl) add(pl);
        return false;
      }

      const legacy =
        obj.gridPlaylistRenderer ||
        obj.playlistRenderer ||
        obj.compactPlaylistRenderer;
      if (legacy && legacy.playlistId) {
        const id = legacy.playlistId;
        const title = extractText(legacy.title).trim();
        if (title) {
          const countText =
            extractText(legacy.videoCountText) ||
            extractText(legacy.videoCountShortText) ||
            legacy.videoCount;
          const thumbList =
            legacy.thumbnail?.thumbnails ||
            legacy.thumbnails?.[0]?.thumbnails ||
            [];
          add({
            id,
            title,
            videoCount: parseCount(countText),
            privacy: normalizePrivacy(extractText(legacy.shortBylineText)),
            subtitle: extractText(legacy.shortBylineText) || "",
            thumbnail: pickThumbnail(thumbList, null),
            isWatchLater: id === "WL",
            isLiked: id === "LL"
          });
        }
        return false;
      }

      if (obj.playlistAddToOptionRenderer && obj.playlistAddToOptionRenderer.playlistId) {
        const r = obj.playlistAddToOptionRenderer;
        const id = r.playlistId;
        const title = extractText(r.title).trim();
        if (title) {
          add({
            id,
            title,
            videoCount: null,
            privacy: normalizePrivacy(r.privacy),
            subtitle: "",
            thumbnail: "",
            isWatchLater: id === "WL",
            isLiked: id === "LL",
            isEditable: true
          });
        }
        return false;
      }

      return true;
    });

    return found;
  }

  function extractContinuationToken(root) {
    let token = null;
    walkObjects(root, (obj) => {
      if (token) return false;

      // 1. Standard continuationItemRenderer (covers direct continuationCommand,
      //    commandExecutorCommand.commands[].continuationCommand, buttonRenderer, etc.)
      const cont = obj.continuationItemRenderer;
      if (cont) {
        walkObjects(cont, (sub) => {
          if (token) return false;
          const t =
            sub.continuationCommand?.token ||
            sub.nextContinuationData?.continuation;
          if (typeof t === "string" && t.length > 0) {
            token = t;
            return false;
          }
          return true;
        });
        if (token) return false;
      }

      // 2. Legacy continuations array (e.g. playlistVideoListRenderer.continuations)
      if (obj.nextContinuationData && typeof obj.nextContinuationData.continuation === "string") {
        const t = obj.nextContinuationData.continuation;
        if (t.length > 0) {
          token = t;
          return false;
        }
      }

      return true;
    });
    return token;
  }

  function extractPlaylistVideoListContainer(data) {
    let container = null;
    walkObjects(data, (obj) => {
      if (container) return false;
      if (obj.playlistVideoListRenderer) {
        container = obj.playlistVideoListRenderer;
        return false;
      }
      return true;
    });
    return container;
  }

  function extractContinuationItems(data) {
    const items = [];
    const actions = data?.onResponseReceivedActions || data?.onResponseReceivedEndpoints || [];
    for (const act of actions) {
      const appended = act?.appendContinuationItemsAction?.continuationItems;
      if (Array.isArray(appended)) {
        items.push(...appended);
      }
      const reloaded = act?.reloadContinuationItemsCommand;
      if (reloaded && Array.isArray(reloaded.continuationItems) && reloaded.slot !== "RELOAD_CONTINUATION_SLOT_HEADER") {
        items.push(...reloaded.continuationItems);
      }
    }
    return items;
  }

  function extractAlertsFromResponse(data) {
    const messages = [];
    const alerts = data?.alerts || [];
    for (const a of alerts) {
      const r = a?.alertRenderer || a?.alertWithButtonRenderer;
      const txt = extractText(r?.text).trim();
      if (txt) messages.push(txt);
    }
    return messages.join(" ");
  }

  function extractPlaylistHeaderMeta(data, fallbackId) {
    let title = fallbackId === "WL" ? "Watch Later" : "";
    let expectedCount = null;
    let isEditable = fallbackId === "WL";
    let ownerName = "";
    let isSaved = false;
    const alertMessage = extractAlertsFromResponse(data);
    const unsaveCommand = extractUnsaveCommand(data?.header || data, fallbackId);

    const header = data?.header?.playlistHeaderRenderer;
    if (header) {
      title = extractText(header.title).trim() || title;
      ownerName = extractText(header.ownerText).trim() || ownerName;
      if (typeof header.numVideosText === "object") {
        expectedCount = parseCount(extractText(header.numVideosText));
      }
      if (expectedCount === null && Array.isArray(header.stats)) {
        for (const s of header.stats) {
          const c = parseCount(extractText(s));
          if (c !== null) {
            expectedCount = c;
            break;
          }
        }
      }
      if (header.isEditable === true || header.editableDetails?.canDelete) {
        isEditable = true;
      } else if (header.isEditable === false && fallbackId !== "WL" && fallbackId !== "LL") {
        isSaved = true;
      }
      if (header.saveButton?.toggleButtonRenderer?.isToggled === true) {
        isSaved = true;
      }
    }

    // Newer pageHeaderRenderer (2024-2026 playlist pages)
    const pageHeader = data?.header?.pageHeaderRenderer;
    if (pageHeader) {
      const vm = pageHeader.content?.pageHeaderViewModel;
      const vmTitle = extractText(vm?.title?.dynamicTextViewModel?.text || pageHeader.pageTitle).trim();
      if (vmTitle) title = vmTitle;
      const rows = vm?.metadata?.contentMetadataViewModel?.metadataRows || [];
      for (const row of rows) {
        for (const part of row?.metadataParts || []) {
          const txt = extractText(part?.text).trim();
          if (/video/i.test(txt)) {
            const c = parseCount(txt);
            if (c !== null) expectedCount = c;
          }
          if (!ownerName && /^by\s+/i.test(txt)) {
            ownerName = txt.replace(/^by\s+/i, "").trim();
          }
        }
      }
    }

    if (unsaveCommand && !isEditable && fallbackId !== "WL" && fallbackId !== "LL") {
      isSaved = true;
    }

    return { title, expectedCount, isEditable, isSaved, ownerName, alertMessage, unsaveCommand };
  }

  function parseGenericVideoRenderer(r, fallbackIndex) {
    if (!r || !r.videoId) return null;
    const videoId = String(r.videoId);
    const setVideoId = r.setVideoId ? String(r.setVideoId) : null;
    const title = extractText(r.title).trim() || "[Untitled Video]";
    const channel =
      extractText(r.shortBylineText).trim() ||
      extractText(r.longBylineText).trim() ||
      extractText(r.ownerText).trim() ||
      "";
    const duration = extractText(r.lengthText).trim();
    const lengthSecondsRaw = parseInt(r.lengthSeconds, 10);
    const durationSeconds = Number.isFinite(lengthSecondsRaw)
      ? lengthSecondsRaw
      : parseDurationSeconds(duration);
    const thumbnail = pickThumbnail(r.thumbnail?.thumbnails, videoId);
    const isPlayable = r.isPlayable !== false;
    const parsedIndex = parseInt(extractText(r.index), 10);

    return {
      // Unique row key handles duplicate videoIds within the same playlist cleanly
      uid: setVideoId ? `${videoId}::${setVideoId}` : `${videoId}::idx_${fallbackIndex}`,
      videoId,
      setVideoId,
      title,
      channel,
      duration,
      durationSeconds,
      thumbnail,
      index: Number.isFinite(parsedIndex) ? parsedIndex : fallbackIndex,
      isPlayable
    };
  }

  function parseVideoFromLockup(lockup, fallbackIndex) {
    if (!lockup || typeof lockup !== "object") return null;
    if (lockup.contentType && lockup.contentType !== "LOCKUP_CONTENT_TYPE_VIDEO") return null;

    const onTap = lockup.rendererContext?.commandContext?.onTap?.innertubeCommand;
    const videoId =
      onTap?.watchEndpoint?.videoId ||
      (typeof lockup.contentId === "string" && lockup.contentId.length === 11 ? lockup.contentId : null);
    if (!videoId) return null;

    const metaVm = lockup.metadata?.lockupMetadataViewModel;
    const title = extractText(metaVm?.title).trim();
    if (!title) return null;

    let channel = "";
    const rows = metaVm?.metadata?.contentMetadataViewModel?.metadataRows || [];
    if (rows[0]?.metadataParts?.[0]?.text) {
      channel = extractText(rows[0].metadataParts[0].text).trim();
    }

    let duration = "";
    const thumbVm = lockup.contentImage?.thumbnailViewModel;
    for (const ov of thumbVm?.overlays || []) {
      for (const b of ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges || []) {
        const txt = b?.thumbnailBadgeViewModel?.text;
        if (txt && /^\d+:\d+/.test(txt.trim())) {
          duration = txt.trim();
        }
      }
    }

    return {
      uid: `${videoId}::idx_${fallbackIndex}`,
      videoId,
      setVideoId: null,
      title,
      channel,
      duration,
      durationSeconds: parseDurationSeconds(duration),
      thumbnail: pickThumbnail(thumbVm?.image?.sources, videoId),
      index: fallbackIndex,
      isPlayable: true
    };
  }

  function parsePlaylistVideoRenderer(r, fallbackIndex) {
    return parseGenericVideoRenderer(r, fallbackIndex);
  }

  function extractVideosFromNodes(nodes, startIndex) {
    const videos = [];
    let idx = startIndex;

    // Primary pass: standard playlistVideoRenderer items
    walkObjects(nodes, (obj) => {
      if (obj.playlistVideoRenderer) {
        const parsed = parseGenericVideoRenderer(obj.playlistVideoRenderer, idx);
        if (parsed) {
          videos.push(parsed);
          idx++;
        }
        return false;
      }
      return true;
    });

    if (videos.length > 0) return videos;

    // Fallback pass: support alternate YouTube renderers (courses, podcasts, panel/lockup playlists)
    const seenVideoKeys = new Set();
    walkObjects(nodes, (obj) => {
      const alt =
        obj.playlistPanelVideoRenderer ||
        obj.videoRenderer ||
        obj.gridVideoRenderer ||
        obj.compactVideoRenderer;
      if (alt && alt.videoId) {
        const parsed = parseGenericVideoRenderer(alt, idx);
        if (parsed && !seenVideoKeys.has(parsed.videoId)) {
          seenVideoKeys.add(parsed.videoId);
          videos.push(parsed);
          idx++;
        }
        return false;
      }
      if (obj.lockupViewModel && obj.lockupViewModel.contentType === "LOCKUP_CONTENT_TYPE_VIDEO") {
        const parsed = parseVideoFromLockup(obj.lockupViewModel, idx);
        if (parsed && !seenVideoKeys.has(parsed.videoId)) {
          seenVideoKeys.add(parsed.videoId);
          videos.push(parsed);
          idx++;
        }
        return false;
      }
      return true;
    });

    return videos;
  }

  // ---------------------------------------------------------------------------
  // High-level InnerTube Operations
  // ---------------------------------------------------------------------------

  async function listPlaylists({ signal } = {}) {
    const byId = new Map();

    // Always pin Watch Later at the top
    byId.set("WL", {
      id: "WL",
      browseId: "VLWL",
      title: "Watch Later",
      videoCount: null,
      privacy: "PRIVATE",
      ownerName: "",
      subtitle: "",
      thumbnail: "",
      unsaveCommand: null,
      isWatchLater: true,
      isLiked: false,
      isEditable: true,
      isSaved: false
    });

    function mergePlaylist(pl) {
      if (!pl || !pl.id) return;
      const existing = byId.get(pl.id);
      if (!existing) {
        byId.set(pl.id, {
          id: pl.id,
          browseId: pl.browseId || (pl.id.startsWith("VL") ? pl.id : `VL${pl.id}`),
          title: pl.title,
          videoCount: pl.videoCount ?? null,
          privacy: pl.privacy ?? null,
          ownerName: pl.ownerName || "",
          subtitle: pl.subtitle || "",
          thumbnail: pl.thumbnail || "",
          unsaveCommand: pl.unsaveCommand || null,
          isWatchLater: pl.id === "WL",
          isLiked: pl.id === "LL",
          isEditable: pl.isEditable ?? (pl.id === "WL"),
          isSaved: Boolean(pl.isSaved)
        });
      } else {
        if (pl.title && existing.id !== "WL") existing.title = existing.title || pl.title;
        if (pl.browseId && !existing.browseId) existing.browseId = pl.browseId;
        if (pl.videoCount != null && existing.videoCount == null) existing.videoCount = pl.videoCount;
        if (pl.privacy && !existing.privacy) existing.privacy = pl.privacy;
        if (pl.ownerName && !existing.ownerName) existing.ownerName = pl.ownerName;
        if (pl.thumbnail && !existing.thumbnail) existing.thumbnail = pl.thumbnail;
        if (pl.subtitle && !existing.subtitle) existing.subtitle = pl.subtitle;
        if (pl.unsaveCommand && !existing.unsaveCommand) existing.unsaveCommand = pl.unsaveCommand;
        if (pl.isEditable) {
          existing.isEditable = true;
          existing.isSaved = false;
        } else if (pl.isSaved && !existing.isEditable) {
          existing.isSaved = true;
        }
      }
    }

    // 1. Primary: FEplaylist_aggregation (with pagination)
    let aggregationCount = 0;
    try {
      let page = await innerTubePost("browse", { browseId: "FEplaylist_aggregation" }, { signal });
      const seenTokens = new Set();

      for (let p = 0; p < MAX_PLAYLIST_LIST_PAGES; p++) {
        const batch = extractPlaylistsFromBrowseResponse(page);
        for (const pl of batch) {
          if (pl.id !== "WL") aggregationCount++;
          mergePlaylist(pl);
        }

        const nextToken = extractContinuationToken(page);
        if (!nextToken || seenTokens.has(nextToken)) break;
        seenTokens.add(nextToken);
        await sleep(PAGE_DELAY_MS, signal);
        page = await innerTubePost("browse", { continuation: nextToken }, { signal });
      }
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      // Fall through to FElibrary fallback
    }

    // 2. Fallback: FElibrary if FEplaylist_aggregation returned no custom playlists
    if (aggregationCount === 0) {
      try {
        const lib = await innerTubePost("browse", { browseId: "FElibrary" }, { signal });
        for (const pl of extractPlaylistsFromBrowseResponse(lib)) {
          mergePlaylist(pl);
        }
      } catch (err) {
        if (err?.name === "AbortError") throw err;
      }
    }

    // 3. Authoritative owned/editable check via playlist/get_add_to_playlist
    // Returns ONLY playlists the user owns (plus WL), catching empty ones and identifying saved external playlists.
    // Read-only query: passing a dummy videoId returns every user-owned editable playlist without modifying anything.
    const ownedIds = new Set(["WL"]);
    let gotOwnedList = false;
    for (const payload of [
      { excludeWatchLater: false, videoIds: ["dQw4w9WgXcQ"] },
      { excludeWatchLater: false }
    ]) {
      try {
        const addTo = await innerTubePost("playlist/get_add_to_playlist", payload, { signal, retries: 0 });
        const owned = extractPlaylistsFromBrowseResponse(addTo);
        if (owned.length > 0) {
          gotOwnedList = true;
          for (const pl of owned) {
            ownedIds.add(pl.id);
            mergePlaylist({ ...pl, isEditable: true, isSaved: false });
          }
          break;
        }
      } catch (err) {
        if (err?.name === "AbortError") throw err;
      }
    }

    // Mark playlists from FEplaylist_aggregation that are NOT in ownedIds (and not WL/LL) as saved external playlists
    if (gotOwnedList) {
      for (const pl of byId.values()) {
        if (!pl.isWatchLater && !pl.isLiked && !ownedIds.has(pl.id)) {
          pl.isSaved = true;
          pl.isEditable = false;
        }
      }
    }

    const playlists = Array.from(byId.values());
    return { playlists };
  }

  async function getPlaylistVideos({ playlistId, browseId: explicitBrowseId }, { signal, onProgress } = {}) {
    if (!playlistId) throw new Error("playlistId is required");
    const browseId = explicitBrowseId || (playlistId.startsWith("VL") ? playlistId : `VL${playlistId}`);

    const firstPage = await innerTubePost("browse", { browseId }, { signal });
    const meta = extractPlaylistHeaderMeta(firstPage, playlistId);

    const listContainer = extractPlaylistVideoListContainer(firstPage);
    const videos = [];

    if (listContainer) {
      if (listContainer.isEditable === true) {
        meta.isEditable = true;
        meta.isSaved = false;
      }
      videos.push(...extractVideosFromNodes(listContainer.contents || [], 1));
    }

    // Fallback scan if playlistVideoListRenderer was missing or yielded 0 items (e.g. courses/podcasts/saved)
    if (videos.length === 0) {
      videos.push(...extractVideosFromNodes(firstPage, 1));
    }

    if (onProgress) {
      onProgress({
        phase: "loading",
        loaded: videos.length,
        total: meta.expectedCount
      });
    }

    let token = listContainer
      ? (extractContinuationToken(listContainer) || extractContinuationToken(firstPage?.contents || firstPage))
      : extractContinuationToken(firstPage?.contents || firstPage);

    const seenTokens = new Set();
    let pageNum = 1;

    while (token && !seenTokens.has(token) && pageNum < MAX_VIDEO_PAGES) {
      seenTokens.add(token);
      pageNum++;
      await sleep(PAGE_DELAY_MS, signal);

      const nextPage = await innerTubePost("browse", { continuation: token }, { signal });
      const contItems = extractContinuationItems(nextPage);
      const sourceNodes = contItems.length > 0 ? contItems : nextPage;

      const added = extractVideosFromNodes(sourceNodes, videos.length + 1);
      videos.push(...added);

      if (onProgress) {
        onProgress({
          phase: "loading",
          loaded: videos.length,
          total: meta.expectedCount
        });
      }

      token = extractContinuationToken(sourceNodes) || (contItems.length > 0 ? extractContinuationToken(nextPage) : null);
    }

    // Normalize 1-based sequential index
    for (let i = 0; i < videos.length; i++) {
      videos[i].index = i + 1;
    }

    return {
      playlistId,
      title: meta.title || playlistId,
      expectedCount: meta.expectedCount ?? videos.length,
      isEditable: meta.isEditable,
      isSaved: meta.isSaved,
      ownerName: meta.ownerName || "",
      alertMessage: meta.alertMessage || "",
      unsaveCommand: meta.unsaveCommand || null,
      videos
    };
  }

  async function renamePlaylist({ playlistId, title }, { signal } = {}) {
    if (!playlistId) throw new Error("playlistId is required.");
    if (playlistId === "WL" || playlistId === "LL") {
      throw new Error("Built-in playlists cannot be renamed.");
    }
    const trimmed = typeof title === "string" ? title.trim() : "";
    if (!trimmed) throw new Error("Playlist title cannot be empty.");

    const data = await innerTubePost(
      "browse/edit_playlist",
      {
        playlistId,
        actions: [
          {
            action: "ACTION_SET_PLAYLIST_NAME",
            playlistName: trimmed
          }
        ]
      },
      { signal, retries: 1 }
    );
    verifyEditResponse(data, "Rename playlist");
    return { playlistId, title: trimmed };
  }

  async function deletePlaylist({ playlistId }, { signal } = {}) {
    if (!playlistId) throw new Error("playlistId is required.");
    if (playlistId === "WL" || playlistId === "LL") {
      throw new Error("Built-in playlists cannot be deleted.");
    }

    const data = await innerTubePost(
      "playlist/delete",
      { playlistId },
      { signal, retries: 1 }
    );
    if (data?.error) {
      throw new Error(data.error.message || "YouTube refused to delete this playlist.");
    }
    return { deleted: true, playlistId };
  }

  async function removeSavedPlaylist({ playlistId, unsaveCommand }, { signal } = {}) {
    if (!playlistId) throw new Error("playlistId is required");
    if (playlistId === "WL" || playlistId === "LL") {
      throw new Error("Cannot remove built-in playlists.");
    }

    if (unsaveCommand?.kind === "feedback" && unsaveCommand.feedbackToken) {
      const data = await innerTubePost(
        "feedback",
        { feedbackTokens: [unsaveCommand.feedbackToken] },
        { signal, retries: 1 }
      );
      if (data?.error) {
        throw new Error(data.error.message || "Failed to remove saved playlist.");
      }
      return { removed: true, playlistId };
    }

    const payload =
      unsaveCommand?.kind === "like_removelike" && unsaveCommand.target
        ? {
            target: unsaveCommand.target,
            ...(unsaveCommand.params ? { params: unsaveCommand.params } : {})
          }
        : { target: { playlistId } };

    const data = await innerTubePost("like/removelike", payload, { signal, retries: 1 });
    if (data?.error) {
      throw new Error(data.error.message || "Failed to remove saved playlist from library.");
    }
    return { removed: true, playlistId };
  }

  function verifyEditResponse(data, contextLabel) {
    if (!data || typeof data !== "object") {
      throw new Error(`${contextLabel}: Empty response from YouTube.`);
    }
    if (data.error) {
      const msg = data.error.message || JSON.stringify(data.error);
      throw new Error(`${contextLabel}: ${msg}`);
    }
    if (data.status && data.status !== "STATUS_SUCCEEDED") {
      throw new Error(`${contextLabel}: YouTube returned ${data.status}.`);
    }
    return data;
  }

  async function executeBatchedEdit({ playlistId, actions, label, phase, onProgress, signal }) {
    const total = actions.length;
    let completed = 0;

    for (let offset = 0; offset < total; offset += BATCH_SIZE) {
      if (signal?.aborted) {
        throw new DOMException("Operation aborted", "AbortError");
      }

      if (offset > 0) {
        await sleep(BATCH_DELAY_MS, signal);
      }

      const chunk = actions.slice(offset, offset + BATCH_SIZE);
      const data = await innerTubePost(
        "browse/edit_playlist",
        { playlistId, actions: chunk },
        { signal, retries: 2 }
      );
      verifyEditResponse(data, label);

      completed += chunk.length;
      if (onProgress) {
        onProgress({ phase, completed, total });
      }
    }

    return { completed, total };
  }

  async function addVideos({ playlistId, videos }, { signal, onProgress } = {}) {
    if (!playlistId) throw new Error("Destination playlistId is required.");
    if (!Array.isArray(videos) || videos.length === 0) return { completed: 0, total: 0 };

    const actions = videos.map((v) => ({
      action: "ACTION_ADD_VIDEO",
      addedVideoId: typeof v === "string" ? v : v.videoId
    }));

    return executeBatchedEdit({
      playlistId,
      actions,
      label: "Add to playlist",
      phase: "adding",
      onProgress,
      signal
    });
  }

  async function removeVideos({ playlistId, videos }, { signal, onProgress } = {}) {
    if (!playlistId) throw new Error("Source playlistId is required.");
    if (!Array.isArray(videos) || videos.length === 0) return { completed: 0, total: 0 };

    const actions = videos.map((v) => {
      if (v && typeof v === "object" && v.setVideoId) {
        return {
          action: "ACTION_REMOVE_VIDEO",
          setVideoId: v.setVideoId
        };
      }
      const videoId = typeof v === "string" ? v : v.videoId;
      return {
        action: "ACTION_REMOVE_VIDEO_BY_VIDEO_ID",
        removedVideoId: videoId
      };
    });

    return executeBatchedEdit({
      playlistId,
      actions,
      label: "Remove from playlist",
      phase: "removing",
      onProgress,
      signal
    });
  }

  // SAFE MOVE RULE:
  // Always complete and verify ALL ADD batches to the destination playlist
  // BEFORE executing ANY REMOVE batch on the source playlist.
  async function moveVideos({ sourcePlaylistId, targetPlaylistId, videos }, { signal, onProgress } = {}) {
    if (!sourcePlaylistId || !targetPlaylistId) {
      throw new Error("Both source and destination playlist IDs are required.");
    }
    if (sourcePlaylistId === targetPlaylistId) {
      throw new Error("Source and destination playlists are the same.");
    }
    if (!Array.isArray(videos) || videos.length === 0) {
      return { added: 0, removed: 0 };
    }

    const total = videos.length;
    let addedSoFar = 0;

    // Phase 1: Add & verify every batch before touching source
    try {
      await addVideos(
        { playlistId: targetPlaylistId, videos },
        {
          signal,
          onProgress: ({ completed }) => {
            addedSoFar = completed;
            if (onProgress) {
              onProgress({
                phase: "adding",
                completed,
                total,
                overallCompleted: completed,
                overallTotal: total * 2
              });
            }
          }
        }
      );
    } catch (err) {
      const wrapped = new Error(
        `Move stopped during ADD (${addedSoFar}/${total} added). No videos were removed from the source playlist so nothing was lost. Details: ${err.message}`
      );
      wrapped.safeAbortedBeforeRemove = true;
      wrapped.addedCount = addedSoFar;
      throw wrapped;
    }

    // Small pause between ADD phase and REMOVE phase
    await sleep(BATCH_DELAY_MS, signal);

    // Phase 2: All videos verified in target -> safe to remove from source
    await removeVideos(
      { playlistId: sourcePlaylistId, videos },
      {
        signal,
        onProgress: ({ completed }) => {
          if (onProgress) {
            onProgress({
              phase: "removing",
              completed,
              total,
              overallCompleted: total + completed,
              overallTotal: total * 2
            });
          }
        }
      }
    );

    return { added: total, removed: total };
  }

  async function createPlaylist({ title, privacyStatus = "PRIVATE", videoIds = [] }, { signal } = {}) {
    const trimmed = typeof title === "string" ? title.trim() : "";
    if (!trimmed) throw new Error("Playlist title cannot be empty.");

    const validPrivacy = ["PRIVATE", "UNLISTED", "PUBLIC"].includes(privacyStatus)
      ? privacyStatus
      : "PRIVATE";

    const payload = {
      title: trimmed,
      privacyStatus: validPrivacy
    };
    if (Array.isArray(videoIds) && videoIds.length > 0 && videoIds.length <= BATCH_SIZE) {
      payload.videoIds = videoIds;
    }

    const data = await innerTubePost("playlist/create", payload, { signal, retries: 1 });
    if (!data || !data.playlistId) {
      const errMsg = data?.error?.message || "YouTube did not return a new playlistId.";
      throw new Error(`Failed to create playlist "${trimmed}": ${errMsg}`);
    }

    return {
      playlistId: data.playlistId,
      title: trimmed,
      privacy: validPrivacy
    };
  }

  async function createAndMoveVideos(
    { sourcePlaylistId, title, privacyStatus = "PRIVATE", videos = [], copyOnly = false },
    { signal, onProgress } = {}
  ) {
    if (onProgress) {
      onProgress({
        phase: "creating",
        completed: 0,
        total: videos.length,
        overallCompleted: 0,
        overallTotal: Math.max(1, copyOnly ? videos.length : videos.length * 2)
      });
    }

    // Create empty playlist first so every video addition is uniformly batched & verified
    const created = await createPlaylist({ title, privacyStatus }, { signal });

    if (videos.length > 0) {
      if (copyOnly) {
        await addVideos(
          { playlistId: created.playlistId, videos },
          {
            signal,
            onProgress: ({ completed, total }) => {
              if (onProgress) {
                onProgress({
                  phase: "adding",
                  completed,
                  total,
                  overallCompleted: completed,
                  overallTotal: total
                });
              }
            }
          }
        );
      } else {
        await moveVideos(
          {
            sourcePlaylistId,
            targetPlaylistId: created.playlistId,
            videos
          },
          { signal, onProgress }
        );
      }
    }

    return {
      playlist: {
        id: created.playlistId,
        title: created.title,
        privacy: created.privacy,
        videoCount: videos.length,
        subtitle: "",
        thumbnail: videos[0]?.thumbnail || "",
        isWatchLater: false,
        isLiked: false,
        isEditable: true
      },
      moved: !copyOnly,
      count: videos.length
    };
  }

  function ping() {
    let signedIn = false;
    let sessionIndex = "0";
    let ready = false;
    try {
      const cfg = getSessionConfig();
      signedIn = cfg.loggedIn;
      sessionIndex = cfg.sessionIndex;
      ready = true;
    } catch (_) {
      ready = false;
    }
    const urlParams = new URLSearchParams(window.location.search);
    const currentPlaylistId = urlParams.get("list") || null;
    return { ready, signedIn, sessionIndex, currentPlaylistId };
  }

  // ---------------------------------------------------------------------------
  // postMessage RPC Bridge (MAIN <-> ISOLATED)
  // ---------------------------------------------------------------------------

  const METHODS = {
    ping,
    listPlaylists,
    getPlaylistVideos,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addVideos,
    removeVideos,
    moveVideos,
    createAndMoveVideos,
    removeSavedPlaylist
  };

  if (IS_BROWSER) {
    window.addEventListener("message", async (event) => {
      if (event.source !== window) return;
      if (event.origin !== window.location.origin) return;
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;

      if (msg.type === MSG_ABORT && msg.requestId) {
        const ctrl = activeControllers.get(msg.requestId);
        if (ctrl) ctrl.abort();
        return;
      }

      if (msg.type !== MSG_REQ || !msg.requestId || !msg.method) return;

      const handler = METHODS[msg.method];
      if (!handler) {
        window.postMessage(
          {
            type: MSG_RES,
            requestId: msg.requestId,
            ok: false,
            error: { message: `Unknown method: ${msg.method}` }
          },
          window.location.origin
        );
        return;
      }

      const controller = new AbortController();
      activeControllers.set(msg.requestId, controller);

      const onProgress = (progress) => {
        window.postMessage(
          {
            type: MSG_PROGRESS,
            requestId: msg.requestId,
            progress
          },
          window.location.origin
        );
      };

      try {
        const result = await handler(msg.params || {}, {
          signal: controller.signal,
          onProgress
        });
        window.postMessage(
          {
            type: MSG_RES,
            requestId: msg.requestId,
            ok: true,
            result
          },
          window.location.origin
        );
      } catch (err) {
        window.postMessage(
          {
            type: MSG_RES,
            requestId: msg.requestId,
            ok: false,
            error: {
              name: err?.name || "Error",
              message: err?.message || String(err),
              safeAbortedBeforeRemove: Boolean(err?.safeAbortedBeforeRemove),
              addedCount: err?.addedCount ?? 0
            }
          },
          window.location.origin
        );
      } finally {
        activeControllers.delete(msg.requestId);
      }
    });
  }

  // Export pure helpers when loaded in Node for automated unit tests
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      extractText,
      parseCount,
      parseDurationSeconds,
      extractPlaylistFromLockup,
      extractPlaylistsFromBrowseResponse,
      extractContinuationToken,
      extractUnsaveCommand,
      parsePlaylistVideoRenderer,
      parseVideoFromLockup,
      extractVideosFromNodes,
      verifyEditResponse,
      BATCH_SIZE,
      BATCH_DELAY_MS
    };
  }
})();
