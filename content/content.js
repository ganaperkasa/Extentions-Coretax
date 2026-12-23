(() => {
  if (window.__CPD_LOADED__) return;
  window.__CPD_LOADED__ = true;

  const HISTORY = "cpd_downloaded_documents";
  const WP = "cpd_nama_wp";
  const BULAN = ["JANUARI","FEBRUARI","MARET","APRIL","MEI","JUNI","JULI",
    "AGUSTUS","SEPTEMBER","OKTOBER","NOVEMBER","DESEMBER"];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const state = { running: false, paused: false, stop: false };
  const $ = (sel) => document.getElementById("cpd-panel")?.shadowRoot.querySelector(sel);

  const pdfButton = (row) => row.querySelector("i.pi-file-pdf")?.closest("button");
  const getRows = () =>
    [...document.querySelectorAll("tbody.p-datatable-tbody > tr")]
      .filter((r) => r.offsetParent !== null && pdfButton(r));
  const signature = () => getRows().map((r) => clean(r.textContent)).join("|");

  function readRow(row) {
    const headers = [...row.closest("table").querySelectorAll("thead tr:first-child th")]
      .map((th) => clean(th.textContent).toLowerCase());
    const cells = row.querySelectorAll(":scope > td");
    const data = {};
    headers.forEach((header, i) => {
      const td = cells[i]?.cloneNode(true);
      td?.querySelector(".p-column-title")?.remove();
      data[header] = clean(td?.textContent);
    });
    return data;
  }

  function detectType(d) {
    if ("nomor pemotongan" in d) return "BUPOT";
    const retur = "nomor retur" in d;
    if (!retur && !("nomor faktur pajak" in d)) return null;
    const masukan = "nama penjual" in d;
    if (retur) return masukan ? "RPM" : "RPK";
    return masukan ? "PM" : "PK";
  }

  function describe(row, namaWP) {
    const d = readRow(row);
    const type = detectType(d);
    if (!type) return null;

    const bulan = clean(d["masa pajak (bulan)"] || d["masa pajak"]).toUpperCase();
    const tahun = d["masa pajak (tahun)"] || d["tahun"] || "";
    const lawan = d["nama pemotong"] || d["nama penjual"] || d["nama pembeli"];
    let parts, numbers;
    if (type === "BUPOT") {
      numbers = [d["nomor pemotongan"]];
      parts = [type, d["jenis pajak"], `${bulan} ${tahun}`, lawan, ...numbers];
    } else if (type.startsWith("R")) {
      numbers = [d["nomor faktur"], d["nomor retur"]];
      parts = [type, `${bulan} ${tahun}`, lawan, ...numbers];
    } else {
      numbers = [d["nomor faktur pajak"]];
      parts = [type, `${bulan} ${tahun}`, lawan, ...numbers, d["referensi"]];
    }
    parts.push(namaWP);

    const name = parts
      .map((p) => clean(p).replace(/[\\/:*?"<>|~]/g, "-") || "-")
      .join("_").slice(0, 200);
    const month = BULAN.indexOf(bulan) + 1;
    return {
      key: [type, ...numbers].join("|"),
      filename: `${month || "-"}. ${name}.pdf`
    };
  }

  function findNext() {
    const next = document.querySelector(".p-paginator-next");
    if (!next || next.disabled || next.classList.contains("p-disabled")) return null;
    return next;
  }

  function status(text) {
    const el = $("#cpd-status");
    if (el) el.textContent = text;
  }

  function progress(done, total) {
    if (!$("#cpd-count")) return;
    $("#cpd-count").textContent = `${done} / ${total}`;
    $("#cpd-bar").style.width = total ? `${Math.round(done / total * 100)}%` : "0%";
  }

  function setButtons(running) {
    if (!$("#cpd-start")) return;
    $("#cpd-start").disabled = running;
    $("#cpd-pause").disabled = !running;
    $("#cpd-stop").disabled = !running;
    $("#cpd-pause").textContent = "Jeda";
  }

  function togglePause() {
    if (!state.running) return;
    state.paused = !state.paused;
    const btn = $("#cpd-pause");
    if (btn) btn.textContent = state.paused ? "Lanjutkan" : "Jeda";
  }

  async function downloadOne(doc) {
    await chrome.runtime.sendMessage({ type: "CPD_SET_PENDING", ...doc.info });
    doc.button.click();
    for (let i = 0; i < 100; i++) {
      await sleep(300);
      const res = await chrome.runtime.sendMessage({ type: "CPD_IS_PENDING" });
      if (!res.pending) return true;
    }
    await chrome.runtime.sendMessage({ type: "CPD_CLEAR_PENDING" });
    return false;
  }

  async function showPanel() {
    if (document.getElementById("cpd-panel")) return;
    const panel = document.createElement("div");
    panel.id = "cpd-panel";
    const root = panel.attachShadow({ mode: "open" });
    root.innerHTML = `
      <div class="cpd-head"><b>Coretax PDF Downloader</b><button id="cpd-close" title="Tutup">×</button></div>
      <div class="cpd-sub" id="cpd-kind"></div>
      <input id="cpd-wp" placeholder="Nama WP">
      <div class="cpd-stat"><span id="cpd-status">Siap</span><b id="cpd-count">0 / 0</b></div>
      <div class="cpd-track"><div id="cpd-bar"></div></div>
      <div class="cpd-actions">
        <button id="cpd-start">Download Semua</button>
        <button id="cpd-pause" disabled>Jeda</button>
        <button id="cpd-stop" disabled>Stop</button>
      </div>
      <div class="cpd-note">Gunakan pada halaman daftar dokumen. Jangan tutup tab selama proses berjalan.</div>
    `;
    const style = document.createElement("style");
    style.textContent = `
      :host{all:initial!important;position:fixed!important;right:18px!important;bottom:18px!important;width:310px!important;
        box-sizing:border-box!important;display:block!important;z-index:2147483647!important;background:#fff!important;
        color:#172554!important;border:1px solid #dbe2f0!important;border-radius:12px!important;padding:14px!important;
        box-shadow:0 8px 30px rgba(15,23,42,.22)!important;font:13px Arial,sans-serif!important}
      .cpd-head{display:flex;justify-content:space-between;align-items:center;font-size:14px}
      button{border:0;border-radius:7px;padding:8px 10px;cursor:pointer;background:#1e2d68;color:#fff}
      button:disabled{opacity:.45;cursor:not-allowed}
      #cpd-close{background:#eef1f7;color:#26345e;padding:2px 8px;font-size:18px}
      .cpd-sub{color:#64748b;margin:8px 0}
      #cpd-wp{width:100%;box-sizing:border-box;border:1px solid #dbe2f0;border-radius:7px;padding:8px 10px}
      .cpd-stat{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin:10px 0}
      #cpd-status{flex:1;min-width:0;overflow-wrap:anywhere;line-height:1.4}
      #cpd-count{white-space:nowrap;line-height:1.4}
      .cpd-track{height:8px;background:#e8edf5;border-radius:9px;overflow:hidden}
      #cpd-bar{height:100%;width:0;background:#16a34a;transition:width .2s}
      .cpd-actions{display:flex;gap:6px;margin-top:12px}
      .cpd-actions button:first-child{flex:1}
      .cpd-note{font-size:11px;color:#64748b;line-height:1.4;margin-top:10px}
    `;
    root.prepend(style);
    document.documentElement.append(panel);
    $("#cpd-close").onclick = () => panel.remove();
    $("#cpd-start").onclick = start;
    $("#cpd-pause").onclick = togglePause;
    $("#cpd-stop").onclick = () => { state.stop = true; state.paused = false; };
    $("#cpd-wp").value = (await chrome.storage.local.get(WP))[WP] || "";
    setButtons(state.running);
    refreshIdle();
  }

  function refreshIdle() {
    if (!$("#cpd-kind")) return;
    const headers = [...document.querySelectorAll("thead tr:first-child th")]
      .map((th) => clean(th.textContent).toLowerCase());
    const kind = headers.includes("nomor pemotongan") ? "Bukti Potong"
      : headers.some((h) => h.startsWith("nomor faktur")) ? "Faktur Pajak" : "Coretax";
    $("#cpd-kind").textContent = `Halaman terdeteksi: ${kind}`;
    if (!state.running && $("#cpd-status").textContent === "Siap") progress(0, getRows().length);
  }

  async function start() {
    if (state.running) return;
    await showPanel();
    const namaWP = clean($("#cpd-wp").value || (await chrome.storage.local.get(WP))[WP]);
    if (!namaWP) return alert("Isi Nama WP dulu.");
    if (!getRows().length) return alert("Data belum ada. Klik Muat data dulu.");
    if (!confirm(`Nama WP: ${namaWP}\nLanjutkan unduh?`)) return;

    await chrome.storage.local.set({ [WP]: namaWP });
    Object.assign(state, { running: true, paused: false, stop: false });
    setButtons(true);
    let done = 0, skipped = 0, page = 1, redownload = null, note = "";

    try {
      const history = (await chrome.storage.local.get(HISTORY))[HISTORY] || [];
      const seen = new Set(history.map((x) => x.identifier));

      while (!state.stop) {
        const docs = getRows()
          .map((row) => ({ button: pdfButton(row), info: describe(row, namaWP) }));

        let processed = 0;
        progress(0, docs.length);

        for (const doc of docs) {
          progress(processed, docs.length);
          while (state.paused && !state.stop) await sleep(250);
          if (state.stop) break;
          if (!doc.info || doc.button.disabled) { skipped++; processed++; continue; }

          if (seen.has(doc.info.key)) {
            if (redownload === null) {
              redownload = confirm("Ada dokumen yang sudah pernah diunduh.\n" +
                "OK = unduh ulang semuanya, Cancel = lewati semuanya.");
            }
            if (!redownload) { skipped++; processed++; continue; }
          }

          status(`Mengunduh halaman ${page}: ${doc.info.filename}`);
          if (!(await downloadOne(doc))) {
            note = `\nBerhenti: unduhan tidak muncul untuk\n${doc.info.filename}`;
            state.stop = true;
            break;
          }
          done++;
          processed++;
          seen.add(doc.info.key);
          await sleep(800);
        }

        progress(processed, docs.length);
        const next = findNext();
        if (state.stop || !next) break;
        const before = signature();
        next.click();
        let changed = false;
        for (let i = 0; i < 40 && !changed; i++) {
          await sleep(400);
          changed = getRows().length > 0 && signature() !== before;
        }
        if (!changed) { note = "\nHalaman berikutnya tidak termuat."; break; }
        page++;
      }
    } catch (error) {
      console.error("[CPD]", error);
      note = "\nTerjadi kesalahan, lihat Console.";
    } finally {
      state.running = false;
      setButtons(false);
      status(`${state.stop ? "Dihentikan" : "Selesai"}: ${done} diunduh, ${skipped} dilewati`);
      alert(`Diunduh: ${done}\nDilewati: ${skipped}${note}`);
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type === "CPD_SHOW") showPanel();
    if (msg?.type === "CPD_START") start();
    if (msg?.type === "CPD_PAUSE") togglePause();
    if (msg?.type === "CPD_STOP") state.stop = true;
    sendResponse({ ok: true });
  });

  setTimeout(showPanel, 1200);
  setInterval(refreshIdle, 1500);
})();