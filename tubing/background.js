// Tubing MV3 background service worker
// Toggles the Tubing overlay when clicking the extension toolbar icon on YouTube.

chrome.action.onClicked.addListener(async (tab) => {
  const isYouTube = typeof tab?.url === "string" && tab.url.startsWith("https://www.youtube.com/");

  if (!isYouTube || !tab?.id) {
    await chrome.tabs.create({ url: "https://www.youtube.com/playlist?list=WL" });
    return;
  }

  try {
    await chrome.tabs.sendMessage(tab.id, { type: "TUBING_TOGGLE" });
  } catch (_err) {
    // Content script wasn't injected yet (e.g. tab was already open before installing/reloading).
    // Avoid disrupting a playing video by flashing a subtle hint on the badge instead of forcing reload.
    try {
      await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#e53935" });
      await chrome.action.setBadgeText({ tabId: tab.id, text: "↻" });
      await chrome.action.setTitle({
        tabId: tab.id,
        title: "Refresh this YouTube tab once to activate Tubing"
      });
      setTimeout(() => {
        chrome.action.setBadgeText({ tabId: tab.id, text: "" }).catch(() => {});
        chrome.action.setTitle({
          tabId: tab.id,
          title: "Open Tubing Playlist Organizer"
        }).catch(() => {});
      }, 4000);
    } catch (_) {
      // Ignore if tab closed
    }
  }
});
