(() => {
  if (window.__CPD_LOADED__) return;
  window.__CPD_LOADED__ = true;

  const STORAGE_KEY = "cpd_downloaded_documents";
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const state = { running: false, paused: false, stop: false };

  const send = (type, extra = {}) =>
    chrome.runtime.sendMessage({ type, ...extra }).catch(() => null);

  function pageKind() {
    const url = location.href.toLowerCase();
    const text = (document.body?.innerText || "").toLowerCase();
    if (url.includes("efaktur") || text.includes("nomor faktur pajak")) return "Faktur Pajak";
    if (url.includes("ebupot") || text.includes("bukti potong saya") || text.includes("nomor pemotongan")) return "Bukti Potong";
    return "Coretax";
  }

  function visible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
  }

  function getRows() {
    return [...document.querySelectorAll("table tbody tr")]
      .filter(visible)
      .filter((row) => row.querySelectorAll("td").length > 1);
  }

  function getIdentifier(row) {
    const headers = [...document.querySelectorAll("table thead th")];
    const headerIndex = headers.findIndex((th) => {
      const t = (th.innerText || "").toLowerCase();
      return t.includes("nomor faktur pajak") || t.includes("nomor pemotongan");
    });

    const cells = [...row.querySelectorAll("td")];
    if (headerIndex >= 0 && cells[headerIndex]) {
      const value = cells[headerIndex].innerText.trim();
      if (value) return value;
    }

    // Fallback: cari teks yang paling menyerupai nomor dokumen di baris.
    const candidates = cells.map((td) => td.innerText.trim()).filter(Boolean);
    return candidates.find((x) => /^[A-Z0-9][A-Z0-9./-]{5,}$/i.test(x)) || candidates[1] || "";
  }

  function isPdfControl(el) {
    const meta = [
      el.getAttribute("aria-label"),
      el.getAttribute("title"),
      el.getAttribute("data-testid"),
      el.className?.baseVal || el.className,
      el.innerText,
      el.querySelector("svg")?.getAttribute("class"),
      el.querySelector("i")?.className
    ].join(" ").toLowerCase();

    const href = el.getAttribute("href") || "";
    return /pdf|download|unduh|file-pdf/.test(meta) || /\.pdf([?#]|$)/i.test(href);
  }

  function findPdfControl(row) {
    const controls = [...row.querySelectorAll('a,button,[role="button"]')].filter(visible);
    const explicit = controls.find(isPdfControl);
    if (explicit) return explicit;

    // Berdasarkan screenshot: tombol PDF merupakan ikon aksi terakhir pada kolom AKSI.
    const firstCell = row.querySelector("td");
    if (firstCell) {
      const actionControls = [...firstCell.querySelectorAll('a,button,[role="button"]')].filter(visible);
      if (actionControls.length >= 2) return actionControls[actionControls.length - 1];
    }
    return null;
  }

  function findNextButton() {
    const candidates = [...document.querySelectorAll('button,a,[role="button"]')].filter(visible);
    return candidates.find((el) => {
      const label = [
        el.getAttribute("aria-label"),
        el.getAttribute("title"),
        el.innerText,
        el.className?.baseVal || el.className
      ].join(" ").toLowerCase();
      return /next|selanjutnya|berikutnya|p-paginator-next|pagination-next/.test(label);
    }) || candidates.find((el) => ["›", ">", "»"].includes((el.innerText || "").trim()));
  }

  function isDisabled(el) {
    return !el || el.disabled || el.getAttribute("aria-disabled") === "true" ||
      el.classList.contains("disabled") || el.closest(".disabled");
  }

  function showPanel() {
    if (document.getElementById("cpd-panel")) return;
    const panel = document.createElement("div");
    panel.id = "cpd-panel";
    panel.innerHTML = `
      <div class="cpd-head"><b>Coretax PDF Downloader</b><button id="cpd-close" title="Tutup">×</button></div>
      <div class="cpd-sub" id="cpd-kind"></div>
      <div class="cpd-stat"><span id="cpd-status">Siap</span><b id="cpd-count">0 / 0</b></div>
      <div class="cpd-track"><div id="cpd-bar"></div></div>
      <div class="cpd-actions">
        <button id="cpd-start">Download Semua</button>
        <button id="cpd-pause" disabled>Jeda</button>
        <button id="cpd-stop" disabled>Stop</button>
      </div>
      <div class="cpd-note">Gunakan pada halaman daftar dokumen. Jangan tutup tab selama proses berjalan.</div>
    `;
    Object.assign(panel.style, {
      position: "fixed", right: "18px", bottom: "18px", width: "310px",
      zIndex: "2147483647", background: "#fff", color: "#172554",
      border: "1px solid #dbe2f0", borderRadius: "12px", padding: "14px",
      boxShadow: "0 8px 30px rgba(15,23,42,.22)", font: "13px Arial,sans-serif"
    });
    const style = document.createElement("style");
    style.textContent = `
      #cpd-panel .cpd-head{display:flex;justify-content:space-between;align-items:center;font-size:14px}
      #cpd-panel button{border:0;border-radius:7px;padding:8px 10px;cursor:pointer;background:#1e2d68;color:#fff}
      #cpd-panel button:disabled{opacity:.45;cursor:not-allowed}
      #cpd-panel #cpd-close{background:#eef1f7;color:#26345e;padding:2px 8px;font-size:18px}
      #cpd-panel .cpd-sub{color:#64748b;margin:8px 0}
      #cpd-panel .cpd-stat{display:flex;justify-content:space-between;margin:10px 0}
      #cpd-panel .cpd-track{height:8px;background:#e8edf5;border-radius:9px;overflow:hidden}
      #cpd-panel #cpd-bar{height:100%;width:0;background:#16a34a;transition:width .2s}
      #cpd-panel .cpd-actions{display:flex;gap:6px;margin-top:12px}
      #cpd-panel .cpd-actions button:first-child{flex:1}
      #cpd-panel .cpd-note{font-size:11px;color:#64748b;line-height:1.4;margin-top:10px}
    `;
    document.documentElement.append(style, panel);
    panel.querySelector("#cpd-kind").textContent = `Halaman terdeteksi: ${pageKind()}`;
    panel.querySelector("#cpd-close").onclick = () => panel.remove();
    panel.querySelector("#cpd-start").onclick = start;
    panel.querySelector("#cpd-pause").onclick = togglePause;
    panel.querySelector("#cpd-stop").onclick = () => { state.stop = true; state.paused = false; };
  }

  function updatePanel(status, done, total) {
    const panel = document.getElementById("cpd-panel");
    if (!panel) return;
    panel.querySelector("#cpd-status").textContent = status;
    panel.querySelector("#cpd-count").textContent = `${done} / ${total}`;
    panel.querySelector("#cpd-bar").style.width = total ? `${Math.round(done / total * 100)}%` : "0%";
  }

  function setButtons(running) {
    const panel = document.getElementById("cpd-panel");
    if (!panel) return;
    panel.querySelector("#cpd-start").disabled = running;
    panel.querySelector("#cpd-pause").disabled = !running;
    panel.querySelector("#cpd-stop").disabled = !running;
  }

  function togglePause() {
    state.paused = !state.paused;
    const btn = document.querySelector("#cpd-pause");
    if (btn) btn.textContent = state.paused ? "Lanjutkan" : "Jeda";
    updatePanel(state.paused ? "Dijeda" : "Melanjutkan...", 0, 0);
  }

  async function waitWhilePaused() {
    while (state.paused && !state.stop) await sleep(250);
  }

  async function waitForPageChange(oldRowsText) {
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      const now = getRows().map(getIdentifier).join("|");
      if (now && now !== oldRowsText) return true;
    }
    return false;
  }

  async function start() {
    if (state.running) return;
    const kind = pageKind();
    if (kind === "Coretax") {
      alert("Halaman tidak dikenali sebagai daftar e-Faktur atau e-Bupot. Buka halaman daftar dokumen terlebih dahulu.");
      return;
    }

    state.running = true;
    state.paused = false;
    state.stop = false;
    setButtons(true);

    try {
      const stored = await chrome.storage.local.get([STORAGE_KEY]);
      const history = stored[STORAGE_KEY] || [];
      const seen = new Set(history.map((x) => x.identifier));
      let done = 0, skipped = 0, failed = 0, page = 1;
      const confirmedDuplicates = new Set();

      while (!state.stop) {
        await waitWhilePaused();
        const rows = getRows();
        if (!rows.length) {
          updatePanel("Tidak ada baris data yang terdeteksi", done, done + failed);
          break;
        }

        const docs = rows.map((row) => ({
          row,
          identifier: getIdentifier(row),
          control: findPdfControl(row)
        })).filter((x) => x.identifier && x.control);

        const duplicates = docs.filter((x) => seen.has(x.identifier));
        if (duplicates.length && !confirmedDuplicates.has("yes")) {
          const choice = confirm(
            `${duplicates.length} dokumen pada halaman ini pernah tercatat selesai diunduh.\n\n` +
            `Pilih OK untuk mengunduh ulang dokumen tersebut, atau Cancel untuk melewatinya.\n` +
            `Pilihan ini berlaku untuk seluruh proses saat ini.`
          );
          confirmedDuplicates.add(choice ? "yes" : "no");
          if (!choice) duplicates.forEach((x) => skipped++);
        }

        const allowDuplicates = confirmedDuplicates.has("yes");
        for (const doc of docs) {
          await waitWhilePaused();
          if (state.stop) break;
          if (seen.has(doc.identifier) && !allowDuplicates) continue;

          try {
            updatePanel(`Mengunduh halaman ${page}: ${doc.identifier}`, done, done + failed + docs.length);
            await send("CPD_SET_PENDING", { identifier: doc.identifier, kind });
            doc.control.click();
            done++;
            seen.add(doc.identifier);
            await sleep(1800);
          } catch (err) {
            failed++;
            console.error("[CPD] Gagal klik dokumen", doc.identifier, err);
          }
        }

        if (state.stop) break;
        const next = findNextButton();
        if (isDisabled(next)) break;

        const oldRowsText = getRows().map(getIdentifier).join("|");
        next.click();
        const changed = await waitForPageChange(oldRowsText);
        if (!changed) {
          updatePanel("Pagination tidak berubah / perlu pemeriksaan selector", done, done + failed);
          break;
        }
        page++;
      }

      updatePanel(
        state.stop ? "Dihentikan" : "Selesai diproses",
        done,
        done + failed
      );
      alert(`Proses selesai.\nDipicu: ${done}\nDilewati: ${skipped}\nGagal klik: ${failed}\n\nCatatan: jumlah dipicu bukan jaminan PDF selesai tersimpan. Periksa daftar unduhan Chrome.`);
    } catch (error) {
      console.error("[CPD]", error);
      updatePanel("Terjadi kesalahan. Lihat Console.", 0, 0);
      alert("Terjadi kesalahan saat menjalankan downloader. Buka Console browser untuk detail.");
    } finally {
      state.running = false;
      setButtons(false);
      const pause = document.querySelector("#cpd-pause");
      if (pause) pause.textContent = "Jeda";
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "CPD_SHOW") showPanel();
    if (message?.type === "CPD_START") start();
    if (message?.type === "CPD_PAUSE") togglePause();
    if (message?.type === "CPD_STOP") state.stop = true;
    sendResponse?.({ ok: true });
  });

  if (/pajak\.go\.id$/i.test(location.hostname)) {
    setTimeout(showPanel, 1200);
  }
})();