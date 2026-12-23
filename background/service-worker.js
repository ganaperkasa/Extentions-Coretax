const HISTORY = "cpd_downloaded_documents";
const CORETAX = /^(blob:)?https:\/\/([^/]+\.)?pajak\.go\.id\//i;
const session = chrome.storage.session;

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "CPD_SET_PENDING") {
    session.set({ pending: { key: msg.key, filename: msg.filename } })
      .then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg?.type === "CPD_IS_PENDING") {
    session.get("pending").then((d) => sendResponse({ pending: !!d.pending }));
    return true;
  }
  if (msg?.type === "CPD_CLEAR_PENDING") {
    session.remove("pending").then(() => sendResponse({ ok: true }));
    return true;
  }
});

// Ganti nama hanya untuk PDF yang berasal dari Coretax dan sedang ditunggu.
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  (async () => {
    const { pending, active = {} } = await session.get(["pending", "active"]);
    const fromCoretax = [item.url, item.finalUrl, item.referrer]
      .some((u) => CORETAX.test(u || ""));
    const isPdf = /pdf/i.test(item.mime) || /\.pdf$/i.test(item.filename);
    if (!pending || !fromCoretax || !isPdf) return suggest();

    active[item.id] = pending.key;
    await session.set({ active });
    await session.remove("pending");
    suggest({ filename: pending.filename, conflictAction: "uniquify" });
  })().catch(() => suggest());
  return true;
});

chrome.downloads.onChanged.addListener(async (delta) => {
  const status = delta.state?.current;
  if (status !== "complete" && status !== "interrupted") return;
  const { active = {} } = await session.get("active");
  const key = active[delta.id];
  if (!key) return;

  if (status === "complete") {
    const data = await chrome.storage.local.get(HISTORY);
    const list = (data[HISTORY] || []).filter((x) => x.identifier !== key);
    list.push({ identifier: key, completedAt: new Date().toISOString() });
    await chrome.storage.local.set({ [HISTORY]: list });
  }
  delete active[delta.id];
  await session.set({ active });
});