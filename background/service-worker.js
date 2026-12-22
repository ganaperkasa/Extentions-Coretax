const STORAGE_KEY = "cpd_downloaded_documents";
let pendingIdentifiers = [];

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "CPD_SET_PENDING" && message.identifier) {
    pendingIdentifiers.push({
      identifier: message.identifier,
      kind: message.kind || "dokumen",
      createdAt: Date.now()
    });
    sendResponse({ ok: true });
    return true;
  }

  if (message?.type === "CPD_GET_STATUS") {
    chrome.storage.local.get([STORAGE_KEY], (data) => {
      sendResponse({
        ok: true,
        downloaded: data[STORAGE_KEY] || []
      });
    });
    return true;
  }
});

chrome.downloads.onCreated.addListener(async (downloadItem) => {
  const pending = pendingIdentifiers.shift();
  if (!pending) return;

  const data = await chrome.storage.local.get(["cpd_active_downloads"]);
  const active = data.cpd_active_downloads || {};
  active[downloadItem.id] = pending;
  await chrome.storage.local.set({ cpd_active_downloads: active });
});

chrome.downloads.onChanged.addListener(async (delta) => {
  if (!delta.state || delta.state.current !== "complete") return;

  const data = await chrome.storage.local.get(["cpd_active_downloads", STORAGE_KEY]);
  const active = data.cpd_active_downloads || {};
  const item = active[delta.id];
  if (!item) return;

  const downloaded = data[STORAGE_KEY] || [];
  const entry = {
    identifier: item.identifier,
    kind: item.kind,
    completedAt: new Date().toISOString()
  };

  const next = downloaded.filter((x) => x.identifier !== entry.identifier);
  next.push(entry);

  delete active[delta.id];
  await chrome.storage.local.set({
    [STORAGE_KEY]: next,
    cpd_active_downloads: active
  });
});

chrome.downloads.onErased.addListener((downloadId) => {
  // Riwayat unduhan extension tidak dihapus ketika riwayat browser dibersihkan.
});