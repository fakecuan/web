// Pengaman order dobel untuk form order D.VA SKATE dan katalog skinsuit.
// Masalah yang ditangani: setelah pesanan tersimpan, WhatsApp kadang tidak terbuka
// (browser dalam Instagram/Facebook/TikTok, popup diblokir, atau izin buka aplikasi
// sudah kedaluwarsa karena penyimpanan lama). Pelanggan lalu menekan kirim lagi dan
// pesanan yang sama masuk dua kali.
// Cara kerja:
// 1. Setiap pesanan diberi ID tetap sebelum disimpan. Isi yang sama (nama, HP, ukuran,
//    alamat, jumlah gambar) dalam 24 jam memakai ID yang sama, jadi orders-db.js tidak
//    membuat dokumen kedua.
// 2. Setelah kirim, form diganti layar "Pesanan sudah terkirim" dengan tombol
//    Buka WhatsApp dan Salin pesan, supaya pelanggan tidak perlu mengisi ulang.
// 3. Pelanggan ingin mengubah pesanan (mis. ganti warna): tombol Ubah pesanan atau, bila mengisi
//    form lagi dalam 6 jam, pilihan "Ganti pesanan tadi". Pesanan baru membawa ID pesanan lama
//    (replaces) dan admin menandai pesanan lama "Diganti oleh #N".

const KEEP_MS = 24 * 60 * 60e3;
const REPLACE_MS = 6 * 60 * 60e3;

export const digits = v => String(v || "").replace(/\D/g, "").replace(/^0/, "62").replace(/^8/, "628");
const norm = v => String(v ?? "").toLowerCase().replace(/\s+/g, " ").trim();

// Sidik isi pesanan (bukan untuk keamanan, hanya pembanding).
export function sigOf(parts) {
  const s = parts.map(norm).join("\u241f");
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

export const newOrderId = prefix => prefix + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function sentLog(key) {
  const read = () => { try { return (JSON.parse(localStorage.getItem(key) || "[]") || []).filter(x => x && Date.now() - x.at < KEEP_MS) } catch { return [] } };
  const write = a => { try { localStorage.setItem(key, JSON.stringify(a.slice(-30))) } catch {} };
  return {
    all: read,
    bySig: sig => read().filter(x => x.sig === sig).pop() || null,
    // Pesanan tersimpan lain (isi berbeda) dari perangkat ini dalam 6 jam,
    // yang belum diganti pesanan lain: kandidat untuk "Ganti pesanan tadi".
    replaceable: sig => read().filter(x => x.saved && !x.replacedBy && x.sig !== sig && Date.now() - x.at < REPLACE_MS).sort((a, b) => a.at - b.at).pop() || null,
    last: () => read().sort((a, b) => a.at - b.at).pop() || null,
    put(entry) { const a = read().filter(x => x.id !== entry.id); a.push({ ...entry, phone: digits(entry.phone) }); write(a); return entry },
    patch(id, more) { const a = read(); const e = a.find(x => x.id === id); if (e) { Object.assign(e, more); write(a) } return e },
  };
}

const time = t => new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let cssDone = false;
function css() {
  if (cssDone) return; cssDone = true;
  const st = document.createElement("style");
  st.textContent = `.og-panel{background:#17171c;border:1px solid #3b6b4f;border-radius:18px;padding:20px;margin:14px 0;color:#f7f7fa;text-align:center;font-family:inherit}
.og-panel.warn{border-color:#8a6a2a}.og-panel h3{margin:0 0 6px;font-size:18px}.og-panel p{margin:6px 0;color:#c9c9d3;font-size:14px;line-height:1.5}
.og-panel .og-wa{display:block;margin:16px 0 8px;padding:16px;border-radius:13px;background:#25d366;color:#06240f;font-weight:900;font-size:16px;text-decoration:none}
.og-panel .og-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}.og-panel button{margin:0;width:100%;padding:12px;border-radius:11px;border:1px solid #3a3a45;background:#26262e;color:#fff;font-weight:800;font-size:13px;box-shadow:none;cursor:pointer}
.og-panel .og-alt{background:transparent;border:0;color:#ff9fc8;text-decoration:underline;margin-top:8px}.og-panel .og-main{background:linear-gradient(100deg,#ed5f9c,#ff8ab8);color:#220d18;border:0;padding:15px;font-size:15px;margin-top:14px}
.og-edit{background:#2a2130;border:1px solid #75435d;border-radius:13px;padding:12px 14px;margin:14px 0;color:#f3d8e5;font-size:13px;display:flex;gap:10px;align-items:center;justify-content:space-between}.og-edit button{width:auto;margin:0;padding:8px 12px;border-radius:9px;border:1px solid #75435d;background:#3a2634;color:#fff;font-size:12px;box-shadow:none;cursor:pointer}
.og-panel small{display:block;color:#8d8d99;font-size:12px;margin-top:10px}@media(max-width:420px){.og-panel .og-row{grid-template-columns:1fr}}`;
  document.head.appendChild(st);
}

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true } catch {}
  try { const ta = document.createElement("textarea"); ta.value = t; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok } catch { return false }
}

// Layar setelah kirim. state: 'saved' | 'already' | 'unsure'
export function sentPanel({ state, at, waUrl, message, adminWa, onNew, onEdit, newLabel = "Buat pesanan baru" }) {
  css();
  const el = document.createElement("div");
  el.className = "og-panel" + (state === "unsure" ? " warn" : "");
  const head = state === "unsure" ? "Pesanan sedang dikirim ke admin" : "✅ Pesanan sudah masuk ke admin";
  const line = state === "already"
    ? `Pesanan dengan isi yang sama sudah Anda kirim pukul ${time(at)}. Tidak perlu memesan ulang.`
    : state === "unsure"
      ? "Koneksi lambat, jadi kirim juga lewat WhatsApp supaya admin pasti menerima. Menekan kirim lagi tidak membuat pesanan dobel."
      : "Langkah terakhir: kirim pesan ke WhatsApp admin D.VA SKATE untuk konfirmasi.";
  const nice = String(adminWa || "").replace(/^62/, "0");
  el.innerHTML = `<h3>${head}</h3><p>${esc(line)}</p>
<a class="og-wa" href="${esc(waUrl)}" rel="noopener">💬 BUKA WHATSAPP</a>
<div class="og-row"><button type="button" data-og="copy">📋 Salin pesan</button><button type="button" data-og="edit">✏️ Ubah pesanan</button></div>
<button type="button" class="og-alt" data-og="new">${esc(newLabel)}</button>
<small>Salah isi atau ingin ganti warna? Tekan Ubah pesanan, pesanan tadi akan diganti (tidak jadi dua).<br>Kalau WhatsApp tidak terbuka: tekan Salin pesan, buka WhatsApp sendiri, lalu kirim ke ${esc(nice)}.</small>`;
  el.querySelector('[data-og="copy"]').addEventListener("click", async e => {
    const ok = await copyText(message); e.target.textContent = ok ? "✓ Pesan tersalin" : "Gagal menyalin";
  });
  el.querySelector('[data-og="new"]').addEventListener("click", () => onNew && onNew());
  const ed = el.querySelector('[data-og="edit"]');
  if (onEdit) ed.addEventListener("click", () => onEdit()); else ed.remove();
  return el;
}

// Sebelum menyimpan: perangkat/nomor ini sudah memesan dalam 6 jam dengan isi lain.
// Pilihan utama: ganti pesanan tadi (tidak jadi dua).
export function replacePanel({ prev, onReplace, onNew, onCancel }) {
  css();
  const el = document.createElement("div");
  el.className = "og-panel warn";
  el.innerHTML = `<h3>Anda sudah memesan pukul ${time(prev.at)}</h3><p>Apakah ini perubahan untuk pesanan tadi (mis. ganti warna atau info)? Pilih Ganti supaya pesanan tidak jadi dua.</p>
<button type="button" class="og-main" data-og="replace">🔁 Ganti pesanan tadi</button>
<div class="og-row" style="margin-top:8px"><button type="button" data-og="new">Ini pesanan lain</button><button type="button" data-og="cancel">Batal</button></div>`;
  el.querySelector('[data-og="replace"]').addEventListener("click", () => onReplace && onReplace());
  el.querySelector('[data-og="new"]').addEventListener("click", () => onNew && onNew());
  el.querySelector('[data-og="cancel"]').addEventListener("click", () => onCancel && onCancel());
  return el;
}

// Pita di atas form saat mengubah pesanan.
export function editBanner({ prev, onCancel }) {
  css();
  const el = document.createElement("div");
  el.className = "og-edit";
  el.innerHTML = `<span>✏️ Mengubah pesanan pukul ${time(prev.at)}. Saat dikirim, pesanan tadi diganti, tidak jadi dua.</span><button type="button">Batal ubah</button>`;
  el.querySelector("button").addEventListener("click", () => onCancel && onCancel());
  return el;
}
