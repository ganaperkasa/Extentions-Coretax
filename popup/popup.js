async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function sendToPage(type) {
  const tab = await activeTab();
  if (!tab?.id || !tab.url?.includes("pajak.go.id")) {
    document.getElementById("message").textContent = "Buka tab Coretax terlebih dahulu.";
    return;
  }
  try {
    await chrome.tabs.sendMessage(tab.id, { type });
    document.getElementById("message").textContent = "Perintah dikirim ke halaman Coretax.";
  } catch {
    document.getElementById("message").textContent = "Refresh halaman Coretax, lalu coba lagi.";
  }
}

document.getElementById("openPanel").addEventListener("click", () => sendToPage("CPD_SHOW"));
document.getElementById("start").addEventListener("click", () => sendToPage("CPD_START"));