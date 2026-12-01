/* ANZO Studio Revisi — projek = file PDF; edit tiap halaman; simpan menimpa PDF.
   Penyimpanan lokal: IndexedDB (projects, pages, blobs, handles). */
'use strict';
(() => {
const APP_VERSION = '1.8';          // naikkan setiap ada perubahan
const APP_DATE = '1 Des 2026';
const PASS_HASH = 'f98204ba6963009734f0398a80f8e44f9d3ef74ebb9c49e5d4f000bd1c102d29';
const BR = window.AnzoApp || null;                         // jembatan APK Android
const APK = !!BR || /[?&]apk=1\b/.test(location.search) || /AnzoStudioApp/.test(navigator.userAgent);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const fmtDate = t => { try { return new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
const safeName = s => String(s || 'file').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'file';

/* ---------------- toast, busy, sheet ---------------- */
let toastT;
function toast(m, ms = 2800) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }
window.toast = toast;
function busy(m) { $('#busy').hidden = !m; if (m) $('#busyMsg').textContent = m; }

let SHEET_CLOSE = null;
function openSheet(build) {
  return new Promise(res => {
    const sh = $('#sheet'), card = sh.firstElementChild;
    card.innerHTML = ''; let done = false;
    const close = v => { if (done) return; done = true; sh.hidden = true; card.innerHTML = ''; SHEET_CLOSE = null; res(v); };
    SHEET_CLOSE = close; build(card, close); sh.hidden = false;
    sh.onclick = e => { if (e.target === sh) close(null); };
  });
}
function ask(title, value = '', { ok = 'Simpan', hint = '', multiline = false, type = 'text' } = {}) {
  return openSheet((c, close) => {
    c.innerHTML = `<h3>${esc(title)}</h3>${hint ? `<p>${esc(hint)}</p>` : ''}<form class="f">${multiline ? '<textarea></textarea>' : `<input type="${type}">`}<div class="acts"><button type="button" class="btn" data-x>Batal</button><button class="btn pri">${esc(ok)}</button></div></form>`;
    const inp = c.querySelector('input,textarea'); inp.value = value;
    setTimeout(() => { inp.focus(); try { inp.select(); } catch (e) {} }, 60);
    c.querySelector('[data-x]').onclick = () => close(null);
    c.querySelector('form').onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); close(v || null); };
  });
}
function confirmBox(title, msg, ok = 'Hapus', danger = true) {
  return openSheet((c, close) => {
    c.innerHTML = `<h3>${esc(title)}</h3><p>${esc(msg)}</p><div class="acts"><button class="btn" data-x>Batal</button><button class="btn ${danger ? 'danger' : 'pri'}" data-ok>${esc(ok)}</button></div>`;
    c.querySelector('[data-x]').onclick = () => close(false);
    c.querySelector('[data-ok]').onclick = () => close(true);
  });
}
function menu(title, items) {
  return openSheet((c, close) => {
    c.innerHTML = `<h3>${esc(title)}</h3>`;
    items.filter(Boolean).forEach(it => {
      const b = document.createElement('button');
      b.className = 'menu-item' + (it.danger ? ' danger' : '');
      b.innerHTML = esc(it.label) + (it.sub ? `<small>${esc(it.sub)}</small>` : '');
      b.onclick = () => { close(it.value ?? true); if (it.fn) setTimeout(it.fn, 30); };
      c.append(b);
    });
    const x = document.createElement('button'); x.className = 'btn'; x.textContent = 'Tutup'; x.onclick = () => close(null); c.append(x);
  });
}

/* ---------------- IndexedDB ---------------- */
let db;
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('anzo-studio', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('projects', { keyPath: 'id' });
      d.createObjectStore('pages', { keyPath: 'id' }).createIndex('projectId', 'projectId');
      d.createObjectStore('blobs');
      d.createObjectStore('handles');
    };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function tx(store, mode, fn) {
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode); const r = fn(t.objectStore(store)); let out;
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}
const DB = {
  get: (s, k) => tx(s, 'readonly', o => o.get(k)),
  put: (s, v, k) => tx(s, 'readwrite', o => k === undefined ? o.put(v) : o.put(v, k)),
  del: (s, k) => tx(s, 'readwrite', o => o.delete(k)).catch(() => {}),
  all: s => tx(s, 'readonly', o => o.getAll()),
  pagesOf: pid => tx('pages', 'readonly', o => o.index('projectId').getAll(pid))
};
async function putBlob(b) { const id = uid(); await DB.put('blobs', b, id); return id; }
const getBlob = id => id ? DB.get('blobs', id) : Promise.resolve(null);
async function copyBlob(id) { const b = await getBlob(id); return b ? putBlob(b) : null; }

/* ---------------- gambar ---------------- */
const canvasToBlob = (c, type = 'image/png', q) => new Promise(r => c.toBlob(r, type, q));
async function imgSize(b) { const bm = await createImageBitmap(b); const r = { w: bm.width, h: bm.height }; bm.close && bm.close(); return r; }
async function makeThumb(b) {
  const bm = await createImageBitmap(b); const s = Math.min(1, 360 / bm.width);
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * s)); c.height = Math.max(1, Math.round(bm.height * s));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height);
  bm.close && bm.close(); return canvasToBlob(c, 'image/jpeg', 0.8);
}
async function toJpeg(b, q) {
  const bm = await createImageBitmap(b); const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0); bm.close && bm.close();
  return canvasToBlob(c, 'image/jpeg', q);
}
async function toPng(b) {
  if (b.type === 'image/png') return b;
  const bm = await createImageBitmap(b); const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
  c.getContext('2d').drawImage(bm, 0, 0); bm.close && bm.close(); return canvasToBlob(c, 'image/png');
}
/** gambar lapisan untuk disimpan di PDF: kalau tidak transparan & besar → JPEG */
async function shrinkLayer(b, q) {
  if (/jpe?g/.test(b.type) || b.size < 150 * 1024) return b;
  const bm = await createImageBitmap(b); const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0); bm.close && bm.close();
  const d = x.getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return b;
  const j = await canvasToBlob(c, 'image/jpeg', Math.max(q, 0.85)); return j && j.size < b.size ? j : b;
}
async function whiteBlob(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); return canvasToBlob(c, 'image/png'); }
function blobToB64(b) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(b); }); }
function b64ToBlob(b64, type) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Blob([u], { type }); }
const TURL = new Map();
async function thumbUrl(id) { if (!id) return ''; if (TURL.has(id)) return TURL.get(id); const b = await getBlob(id); const u = b ? URL.createObjectURL(b) : ''; TURL.set(id, u); return u; }

/* ---------------- nomor halaman (#1) di pojok kanan atas gambar ---------------- */
const stampOn = proj => !!proj && proj.stamp !== false;
const pageNum = pg => STATE.proj ? STATE.proj.pages.indexOf(pg.id) + 1 : 0;
function stampGeom(W, H) { const fs = Math.max(12, W * 0.034); return { fs, x: W * 0.962, y: H * 0.02 + fs }; }
function drawStampCtx(ctx, W, H, n) {
  const g = stampGeom(W, H); ctx.save();
  ctx.font = `700 ${g.fs}px Archivo, Inter, Arial, sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = g.fs * 0.25; ctx.fillStyle = '#ffffff';
  ctx.fillText('#' + n, g.x, g.y); ctx.restore();
}
/** gambar + nomor halaman (PNG, tanpa kompresi) */
async function stampBlob(b, n) {
  await document.fonts.load('700 20px Archivo').catch(() => {});
  const bm = await createImageBitmap(b); const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
  const x = c.getContext('2d'); x.drawImage(bm, 0, 0); bm.close && bm.close(); drawStampCtx(x, c.width, c.height, n);
  return canvasToBlob(c, 'image/png');
}
/** gambar final halaman untuk disalin / dibagikan / disimpan */
async function pageImage(pg, v) { v = v || curV(pg); const b = await flatten(v); const n = pageNum(pg); return n && stampOn(STATE.proj) ? stampBlob(b, n) : b; }
function pdfDrawStamp(page, n, font) {
  const { PDFLib: L } = window; const box = page.getCropBox ? page.getCropBox() : { x: 0, y: 0, ...page.getSize() };
  const W = box.width, H = box.height, g = stampGeom(W, H), t = '#' + n, tw = font.widthOfTextAtSize(t, g.fs);
  page.drawText(t, { x: box.x + g.x - tw, y: box.y + H - g.y, size: g.fs, font, color: L.rgb(1, 1, 1) });
}
function pdfRemoveStamp(page) { // nomor dari simpanan sebelumnya = content stream terakhir halaman
  const C = page.node.Contents(); if (C instanceof PDFLib.PDFArray && C.size() > 1) C.remove(C.size() - 1);
}
function pdfFreshStream(page) { page.contentStream = undefined; page.contentStreamRef = undefined; } // nomor di stream sendiri

/* ---------------- edit & tanda tangan perubahan ---------------- */
const hasEdit = e => !!e && !!((e.objects && e.objects.length) || (e.adj && (e.adj.b || e.adj.c || e.adj.s || e.adj.h)) || e.flipX || e.flipY);
function hashStr(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
const curV = p => p.versions[p.active] || p.versions[0];
const sigOf = p => { const v = curV(p); return v.id + '|' + (hasEdit(v.edit) ? hashStr(JSON.stringify(v.edit)) : '0'); };
const pageDirty = p => p.savedSig !== sigOf(p);
const quality = () => LS.get('anzo-q', 0.82);

/* ---------------- fabric ---------------- */
fabric.filterBackend = new fabric.Canvas2dFilterBackend();
Object.assign(fabric.Object.prototype, { transparentCorners: false, cornerColor: '#f39200', cornerStrokeColor: '#fff', borderColor: '#f39200', cornerStyle: 'circle', cornerSize: 16, touchCornerSize: 40, padding: 4, borderScaleFactor: 2 });
const PROPS = ['blobId', 'nm', 'locked', 'arrow'];
const FONTS = ['Archivo', 'Inter', 'Montserrat', 'Poppins', 'Oswald', 'Bebas Neue', 'Playfair Display', 'Roboto', 'Arial', 'Georgia'];
const SW = ['#d71920', '#f39200', '#ffd400', '#14975a', '#1f6fd1', '#1f3a68', '#7b3fb3', '#ffffff', '#9a9da3', '#2b2d31', '#000000'];
function loadFImg(url) { return new Promise((res, rej) => fabric.Image.fromURL(url, (img, err) => (err || !img || !img.width) ? rej(new Error('Gambar tidak bisa dimuat')) : res(img))); }
function adjFilters(adj) {
  const F = fabric.Image.filters, f = []; if (!adj) return f;
  if (adj.b) f.push(new F.Brightness({ brightness: adj.b / 100 }));
  if (adj.c) f.push(new F.Contrast({ contrast: adj.c / 100 }));
  if (adj.s) f.push(new F.Saturation({ saturation: adj.s / 100 }));
  if (adj.h) f.push(new F.HueRotation({ rotation: adj.h / 180 }));
  return f;
}
function applyBase(img, e) {
  img.set({ left: 0, top: 0, originX: 'left', originY: 'top', flipX: !!(e && e.flipX), flipY: !!(e && e.flipY), selectable: false, evented: false });
  img.filters = adjFilters(e && e.adj); img.applyFilters();
}
async function loadFonts(objs) {
  const fams = new Set((objs || []).filter(o => o.fontFamily).map(o => `${o.fontStyle === 'italic' ? 'italic ' : ''}${o.fontWeight || 400} 40px "${o.fontFamily}"`));
  await Promise.all([...fams].map(f => document.fonts.load(f).catch(() => {})));
}
async function enliven(objs) {
  if (!objs || !objs.length) return [];
  await loadFonts(objs);
  const prep = (await Promise.all(objs.map(async o => {
    if (o.type === 'image') { const b = o.blobId && await getBlob(o.blobId); return b ? { ...o, src: URL.createObjectURL(b) } : null; }
    return o;
  }))).filter(Boolean);
  return new Promise(res => fabric.util.enlivenObjects(prep, list => res(list.filter(Boolean))));
}
function ser(o) { const j = o.toObject(PROPS); if (j.type === 'image') j.src = ''; return j; }
function lockApply(o) { const l = !!o.locked; o.selectable = !l; o.evented = !l; }

/** gambar akhir sebuah versi (gambar dasar + semua edit). Tanpa edit = file asli apa adanya. */
async function flatten(v, type = 'image/png', q) {
  const base = await getBlob(v.blobId);
  if (!hasEdit(v.edit)) return base;
  const sc = new fabric.StaticCanvas(document.createElement('canvas'), { width: v.w, height: v.h, enableRetinaScaling: false });
  if (type === 'image/jpeg') sc.backgroundColor = '#fff';
  const url = URL.createObjectURL(base);
  try {
    const img = await loadFImg(url); applyBase(img, v.edit); sc.setBackgroundImage(img);
    (await enliven(v.edit.objects)).forEach(o => sc.add(o));
    sc.renderAll();
    const el = sc.toCanvasElement(1);
    return await canvasToBlob(el, type, q);
  } finally { sc.dispose(); URL.revokeObjectURL(url); }
}

/* ---------------- projek & halaman ---------------- */
async function getPages(proj) { const all = await DB.pagesOf(proj.id); const m = new Map(all.map(p => [p.id, p])); return proj.pages.map(id => m.get(id)).filter(Boolean); }
async function saveProj(p) { p.updated = Date.now(); await DB.put('projects', p); }
async function savePage(pg) { pg.updated = Date.now(); await DB.put('pages', pg); }
async function newPage(proj, blob, name, extra = {}) {
  const { w, h } = await imgSize(blob);
  const pg = { id: uid(), projectId: proj.id, name, note: '', target: 'Keduanya', done: false, marks: false, pdfIndex: null, ptW: null, ptH: null,
    versions: [{ id: uid(), name: 'Asli', blobId: await putBlob(blob), w, h, edit: null }], active: 0, thumbId: await putBlob(await makeThumb(blob)), savedSig: null, ...extra };
  await savePage(pg); return pg;
}
async function refreshThumb(pg) {
  const b = await flatten(curV(pg)); const old = pg.thumbId;
  pg.thumbId = await putBlob(await makeThumb(b)); if (old) { DB.del('blobs', old); TURL.delete(old); }
  await savePage(pg);
}
function blobIdsOfEdit(e) { return (e && e.objects || []).filter(o => o.blobId).map(o => o.blobId); }
async function deletePageData(pg) {
  for (const v of pg.versions) { DB.del('blobs', v.blobId); blobIdsOfEdit(v.edit).forEach(id => DB.del('blobs', id)); }
  if (pg.thumbId) DB.del('blobs', pg.thumbId);
  await DB.del('pages', pg.id);
}
async function cloneVersion(v) {
  const n = JSON.parse(JSON.stringify(v)); n.blobId = await copyBlob(v.blobId);
  if (n.edit) for (const o of n.edit.objects || []) if (o.blobId) o.blobId = await copyBlob(o.blobId);
  return n;
}
async function duplicatePage(proj, pg) {
  const n = JSON.parse(JSON.stringify(pg)); n.id = uid(); n.name = pg.name + ' (salinan)';
  n.versions = []; for (const v of pg.versions) n.versions.push(await cloneVersion(v));
  n.thumbId = await copyBlob(pg.thumbId); await savePage(n);
  proj.pages.splice(proj.pages.indexOf(pg.id) + 1, 0, n.id); proj.dirty = true; await saveProj(proj);
  return n;
}
function nextPageName(proj) { return 'Halaman ' + (proj.pages.length + 1); }

/* ---------------- baca PDF ---------------- */
pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
async function renderPdfPage(page, { transparent = false } = {}) {
  const vp1 = page.getViewport({ scale: 1 }); let scale = 2;
  try { // kalau halaman = 1 gambar penuh, render pada resolusi asli gambarnya
    const ops = await page.getOperatorList(); const imgs = [];
    ops.fnArray.forEach((f, k) => { if (f === pdfjsLib.OPS.paintImageXObject) imgs.push(ops.argsArray[k]); });
    if (imgs.length === 1 && imgs[0][1]) scale = Math.max(1, imgs[0][1] / vp1.width);
  } catch (e) {}
  scale = Math.min(scale, 4096 / Math.max(vp1.width, vp1.height));
  const vp = page.getViewport({ scale }); const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const x = c.getContext('2d'); if (!transparent) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
  await page.render({ canvasContext: x, viewport: vp, background: transparent ? 'rgba(0,0,0,0)' : undefined }).promise;
  const blob = await canvasToBlob(c, 'image/png'); c.width = c.height = 0;
  return { blob, ptW: vp1.width, ptH: vp1.height };
}
/** file PDF → gambar 1 halaman (pilih halaman kalau lebih dari satu). PNG tanpa kompresi. */
async function pdfFileToImage(file, transparent) {
  busy('Membaca PDF…');
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; busy();
  let n = 1;
  if (pdf.numPages > 1) {
    n = await menu(`Pilih halaman dari ${file.name || 'PDF'}`, Array.from({ length: Math.min(pdf.numPages, 60) }, (_, i) => ({ label: `Halaman ${i + 1}`, value: i + 1 })));
    if (!n) { pdf.destroy(); return null; }
  }
  busy('Mengubah halaman PDF jadi gambar…');
  const page = await pdf.getPage(n); const r = await renderPdfPage(page, { transparent }); pdf.destroy(); busy();
  return r.blob;
}
const isPdf = f => f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
async function readMeta(pdf) {
  try {
    const at = await pdf.getAttachments(); if (!at) return null;
    for (const k in at) if (String(at[k].filename || k).includes('anzo-studio.json')) return JSON.parse(new TextDecoder().decode(at[k].content));
  } catch (e) {}
  return null;
}
/** src: {handle} | {apkUri} | {gd:{id,name,parent}} */
async function importPdf(bytes, fileName, src = {}) {
  busy('Membaca PDF…');
  let pdf = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
  const meta = await readMeta(pdf);
  if (meta && meta.pages && meta.pages.some(m => m.stamped)) { // render tanpa nomor lama (nomor digambar ulang otomatis)
    try { const d = await PDFLib.PDFDocument.load(bytes.slice(0), { ignoreEncryption: true, updateMetadata: false });
      d.getPages().forEach((pp, i) => { if (meta.pages[i] && meta.pages[i].stamped) pdfRemoveStamp(pp); });
      const clean = await d.save(); pdf.destroy(); pdf = await pdfjsLib.getDocument({ data: clean }).promise; } catch (e) { console.warn('bersihkan nomor', e); }
  }
  const proj = { id: uid(), name: fileName.replace(/\.pdf$/i, ''), fileName: /\.pdf$/i.test(fileName) ? fileName : fileName + '.pdf',
    pdfBlobId: await putBlob(new Blob([bytes], { type: 'application/pdf' })), pages: [], created: Date.now(), updated: Date.now(),
    apkUri: src.apkUri || null, gd: src.gd || null, dirty: false, stamp: meta ? meta.stamp !== false : true };
  for (let i = 1; i <= pdf.numPages; i++) {
    busy(`Membaca halaman ${i} dari ${pdf.numPages}…`);
    const page = await pdf.getPage(i); const r = await renderPdfPage(page); page.cleanup();
    const m = meta && meta.pages && meta.pages[i - 1] || {};
    const pg = await newPage(proj, r.blob, m.name || `Halaman ${i}`, { pdfIndex: i - 1, ptW: r.ptW, ptH: r.ptH, note: m.note || '', target: m.target || 'Keduanya', done: !!m.done, marks: !!m.marks, pdfStamped: !!m.stamped });
    pg.versions[0].fromPdf = true; pg.versions[0].name = 'Dari PDF';
    if (m.edit) { // lapisan edit yang disimpan di dalam PDF
      try {
        const remap = {};
        for (const [k, b] of Object.entries(m.edit.blobs || {})) remap[k] = await putBlob(b64ToBlob(b.d, b.t));
        const edit = JSON.parse(JSON.stringify(m.edit.edit)); (edit.objects || []).forEach(o => { if (o.blobId) o.blobId = remap[o.blobId] || o.blobId; });
        pg.versions.push({ id: uid(), name: m.edit.vname || 'Bisa diedit', blobId: await putBlob(b64ToBlob(m.edit.base, m.edit.mime)), w: m.edit.w, h: m.edit.h, edit });
        pg.active = 1; await refreshThumb(pg);
      } catch (e) { console.warn('lapisan gagal dibaca', e); }
    }
    pg.savedSig = sigOf(pg); await savePage(pg); proj.pages.push(pg.id);
  }
  await saveProj(proj);
  if (src.handle) { try { await DB.put('handles', src.handle, proj.id); } catch (e) {} }
  pdf.destroy(); busy();
  return proj;
}

/* ---------------- susun PDF ---------------- */
async function buildPdf(proj, pages, q) {
  const { PDFDocument } = PDFLib;
  let src = null;
  if (proj.pdfBlobId) { try { const b = await getBlob(proj.pdfBlobId); if (b) src = await PDFDocument.load(await b.arrayBuffer(), { ignoreEncryption: true, updateMetadata: false }); } catch (e) { src = null; } }
  const out = await PDFDocument.create();
  const stamp = stampOn(proj), font = stamp ? await out.embedFont(PDFLib.StandardFonts.HelveticaBold) : null;
  const meta = { v: 1, app: 'ANZO Studio Revisi', stamp, pages: [] };
  const ref = pages.find(p => p.ptW); const refLong = ref ? Math.max(ref.ptW, ref.ptH) : null;
  const sizes = [];
  for (let i = 0; i < pages.length; i++) {
    busy(`Menyusun halaman ${i + 1} dari ${pages.length}…`);
    const pg = pages[i], v = curV(pg);
    const m = { name: pg.name, note: pg.note, target: pg.target, done: pg.done, marks: pg.marks, stamped: stamp };
    if (src && pg.pdfIndex != null && pg.pdfIndex < src.getPageCount() && !pageDirty(pg)) {
      const [cp] = await out.copyPages(src, [pg.pdfIndex]); out.addPage(cp);           // halaman tidak berubah: salin utuh (vektor tetap)
      if (pg.pdfStamped) pdfRemoveStamp(cp);
      if (stamp) { pdfFreshStream(cp); pdfDrawStamp(cp, i + 1, font); }
    } else {
      const base = await getBlob(v.blobId);
      const jpg = !hasEdit(v.edit) && /jpe?g/.test(base.type) ? base : (hasEdit(v.edit) ? await flatten(v, 'image/jpeg', q) : await toJpeg(base, q));
      const img = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
      const long = pg.ptW ? Math.max(pg.ptW, pg.ptH) : (refLong || Math.max(v.w, v.h));
      const s = long / Math.max(v.w, v.h); const W = v.w * s, H = v.h * s;
      const p = out.addPage([W, H]); p.drawImage(img, { x: 0, y: 0, width: W, height: H });
      if (stamp) { pdfFreshStream(p); pdfDrawStamp(p, i + 1, font); }
    }
    if (hasEdit(v.edit)) { // simpan lapisan supaya bisa diedit lagi di HP/PC lain
      let base = await getBlob(v.blobId); const blobs = {};
      if (!/jpe?g/.test(base.type)) base = await toJpeg(base, Math.max(q, 0.85));   // gambar dasar untuk edit ulang, dikompres
      for (const id of blobIdsOfEdit(v.edit)) { let b = await getBlob(id); if (!b) continue; b = await shrinkLayer(b, q); blobs[id] = { t: b.type, d: await blobToB64(b) }; }
      m.edit = { vname: v.name, w: v.w, h: v.h, mime: base.type, base: await blobToB64(base), edit: v.edit, blobs };
    }
    meta.pages.push(m);
  }
  out.getPages().forEach(p => { const s = p.getSize(); sizes.push({ w: s.width, h: s.height }); });
  out.setTitle(proj.name); out.setProducer('ANZO Studio Revisi'); out.setCreator('ANZO Studio Revisi');
  await out.attach(new TextEncoder().encode(JSON.stringify(meta)), 'anzo-studio.json', { mimeType: 'application/json', description: 'Data ANZO Studio Revisi: nama halaman, catatan, lapisan edit' });
  const bytes = await out.save({ useObjectStreams: true });
  return { bytes, sizes };
}

/* ---------------- simpan file ---------------- */
function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
/* APK */
const apkWaits = {}; let apkRq = 0;
window.__anzoPick = (id, info) => { const w = apkWaits[id]; delete apkWaits[id]; if (w) w(info || null); };
const apkPick = (mode, name, mime) => new Promise(res => { const id = 'r' + (++apkRq); apkWaits[id] = res; mode === 'save' ? BR.pickSave(id, name, mime) : BR.pickOpen(id, mime); });
async function apkWrite(token, blob) {
  let r = BR.begin(token); if (r !== 'ok') return r;
  const CH = 768 * 1024;
  for (let o = 0; o < blob.size; o += CH) { r = BR.chunk(token, await blobToB64(blob.slice(o, o + CH))); if (r !== 'ok') { BR.end(token); return r; } }
  return BR.end(token);
}
async function apkRead(token) { const r = await fetch('__anzo/f/' + token, { cache: 'no-store' }); if (!r.ok) throw new Error('File tidak bisa dibaca'); return r.blob(); }
async function saveBlobAs(blob, name) { // untuk gambar halaman, dsb.
  if (BR) { const info = await apkPick('save', name, blob.type); if (!info) return false; const r = await apkWrite(info.token, blob); if (r !== 'ok') throw new Error(r); toast('Tersimpan: ' + (info.name || name)); return true; }
  if (window.showSaveFilePicker && !/Android|iPhone|iPad/.test(navigator.userAgent)) {
    try { const ext = name.split('.').pop(); const h = await showSaveFilePicker({ suggestedName: name, types: [{ description: ext.toUpperCase(), accept: { [blob.type]: ['.' + ext] } }] }); const w = await h.createWritable(); await w.write(blob); await w.close(); toast('Tersimpan'); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  downloadBlob(blob, name); return true;
}

async function saveProject(proj, { asNew = false, toDrive = null } = {}) {
  // 1) siapkan tujuan dulu (izin file harus diminta selagi masih dari ketukan)
  let target = null;
  if (toDrive) target = { kind: 'gdnew', folder: toDrive };
  else if (!asNew && proj.gd && proj.gd.id) {
    const cur = GD.email();
    if (proj.gd.email && cur && proj.gd.email !== cur) {
      const r = await menu(`File ini milik akun ${proj.gd.email}`, [
        { label: `Ganti ke ${proj.gd.email} lalu simpan`, value: 'switch' },
        { label: 'Simpan sebagai file baru di HP/PC', value: 'local' }]);
      if (!r) return;
      if (r === 'switch') { try { await GD.switchAccount(); } catch (e) { return; } if (GD.email() && GD.email() !== proj.gd.email) { toast('Masih masuk sebagai ' + GD.email() + '. Pilih akun ' + proj.gd.email + '.', 5000); return; } }
      else return saveProject(proj, { asNew: true });
    }
    target = { kind: 'gd' };
  }
  else if (BR) {
    let tok = !asNew && proj.apkUri ? BR.tokenFor(proj.apkUri) : '';
    if (!tok) { const info = await apkPick('save', proj.fileName, 'application/pdf'); if (!info) return; tok = info.token; proj.apkUri = info.uri; proj.fileName = info.name || proj.fileName; }
    target = { kind: 'apk', tok };
  } else {
    if (!asNew) {
      const h = await DB.get('handles', proj.id).catch(() => null);
      if (h && h.createWritable) { try { let p = await h.queryPermission({ mode: 'readwrite' }); if (p !== 'granted') p = await h.requestPermission({ mode: 'readwrite' }); if (p === 'granted') target = { kind: 'handle', h }; } catch (e) {} }
    }
    if (!target && window.showSaveFilePicker) {
      try { const h = await showSaveFilePicker({ suggestedName: proj.fileName, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); target = { kind: 'handle', h, isNew: true }; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    if (!target) target = { kind: 'download' };
  }
  // 2) susun PDF
  const pages = await getPages(proj);
  let built;
  try { built = await buildPdf(proj, pages, quality()); } catch (e) { busy(); console.error(e); toast('Gagal menyusun PDF: ' + e.message, 5000); return; }
  const blob = new Blob([built.bytes], { type: 'application/pdf' });
  // 3) tulis
  let msg = '';
  try {
    busy('Menyimpan…');
    if (target.kind === 'handle') { const w = await target.h.createWritable(); await w.write(blob); await w.close(); if (target.isNew) { await DB.put('handles', target.h, proj.id); proj.fileName = target.h.name; msg = 'PDF tersimpan'; } else msg = 'File PDF ditimpa'; }
    else if (target.kind === 'apk') { const r = await apkWrite(target.tok, blob); if (r !== 'ok') throw new Error(r); msg = asNew ? 'PDF tersimpan' : 'File PDF ditimpa'; }
    else if (target.kind === 'gd') { await GD.upload({ id: proj.gd.id, name: proj.fileName }, blob); msg = 'File PDF di Google Drive ditimpa'; }
    else if (target.kind === 'gdnew') { const r = await GD.upload({ name: proj.fileName, parent: target.folder.id }, blob); proj.gd = { id: r.id, name: r.name || proj.fileName, parent: target.folder.id, email: GD.email() }; msg = 'PDF tersimpan di Google Drive · ' + target.folder.name; }
    else { downloadBlob(blob, proj.fileName); msg = 'PDF diunduh (browser ini tidak bisa menimpa file langsung)'; }
  } catch (e) { busy(); toast('Gagal menyimpan: ' + e.message, 5000); return; }
  // 4) PDF baru menjadi sumber projek
  const old = proj.pdfBlobId; proj.pdfBlobId = await putBlob(blob); if (old) DB.del('blobs', old);
  for (let i = 0; i < pages.length; i++) { const pg = pages[i]; pg.pdfIndex = i; pg.ptW = built.sizes[i].w; pg.ptH = built.sizes[i].h; pg.savedSig = sigOf(pg); pg.pdfStamped = stampOn(proj); await savePage(pg); }
  proj.dirty = false; await saveProj(proj);
  busy(); toast(`${msg} · ${fmtSize(blob.size)}`, 4000);
  if (STATE.proj && STATE.proj.id === proj.id) { STATE.proj = proj; if (!$('#project').hidden) renderProject(); }
}

/* ---------------- clipboard ---------------- */
async function clipboardImage() {
  if (BR && BR.clipImage) {
    const s = BR.clipImage(); const info = s ? JSON.parse(s) : null;
    if (info && info.token) { const b = await apkRead(info.token); return b.type.startsWith('image/') ? b : new Blob([b], { type: info.mime || 'image/png' }); }
    return null;
  }
  if (!navigator.clipboard || !navigator.clipboard.read) throw new Error('Browser ini tidak bisa membaca clipboard. Tekan Ctrl+V.');
  const items = await navigator.clipboard.read();
  for (const it of items) { const t = it.types.find(x => x.startsWith('image/')); if (t) return it.getType(t); }
  return null;
}
async function pasteButton(handler) {
  try { const b = await clipboardImage(); if (!b) { toast('Tidak ada gambar di clipboard. Salin gambarnya dulu (mis. dari ChatGPT: tekan lama → Salin).', 4500); return; } await handler(b); }
  catch (e) { toast(e.name === 'NotAllowedError' ? 'Izin clipboard ditolak. Izinkan, atau tekan Ctrl+V.' : (e.message || 'Gagal membaca clipboard'), 4500); }
}
document.addEventListener('paste', e => {
  if (e.target.closest && e.target.closest('input,textarea')) return;
  const f = [...(e.clipboardData && e.clipboardData.files || [])].find(x => x.type.startsWith('image/'));
  if (!f) return; e.preventDefault();
  if (!$('#editor').hidden && ED.pg) pastedInEditor(f);
  else if (!$('#project').hidden && STATE.proj) addPagesFromBlobs([f], 'Ditempel');
  else if (!$('#projects').hidden) newProjectFromImages([f]);
});
async function copyText(t) {
  try { if (BR && BR.copyText) { BR.copyText(t); return true; } await navigator.clipboard.writeText(t); return true; } catch (e) { return false; }
}

/* ---------------- Google Drive ---------------- */
const GD = (() => {
  const SCOPE = 'https://www.googleapis.com/auth/drive';
  const REDIRECT = 'https://fakecuan.github.io/web/sseditor/oauth.html';
  const GDF = 'application/vnd.google-apps.folder', GDS = 'application/vnd.google-apps.shortcut';
  let cid = LS.get('gdCid', ''), tok = LS.get('anzoGdTok', null), wait = null;
  fetch('../sseditor/gdrive.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => { if (j && j.clientId && !cid) cid = j.clientId; }).catch(() => {});
  const ok = () => tok && tok.t && tok.exp > Date.now() + 60e3;
  function login() {
    if (!cid) return Promise.reject(new Error('Client ID Google belum termuat, coba lagi'));
    const u = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: cid, redirect_uri: REDIRECT, response_type: 'token', scope: SCOPE, include_granted_scopes: 'true', prompt: 'select_account', state: BR ? 'anzo' : 'anzo-web' });
    if (BR) BR.openUrl(u); else { const w = window.open(u, 'gdauth', 'width=480,height=640'); if (!w) location.href = u; }
    return new Promise((res, rej) => { wait = { res, rej }; });
  }
  function done(q) {
    const p = new URLSearchParams(q || ''), w = wait; wait = null;
    if (p.get('access_token')) {
      tok = { t: p.get('access_token'), exp: Date.now() + (+p.get('expires_in') || 3600) * 1000 }; LS.set('anzoGdTok', tok);
      fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)', { headers: { Authorization: 'Bearer ' + tok.t } })
        .then(r => r.ok ? r.json() : null).then(j => { if (j && j.user && tok) { tok.email = j.user.emailAddress; tok.nm = j.user.displayName; LS.set('anzoGdTok', tok); toast('Google Drive: ' + tok.email); if (!$('#gd').hidden) render(); } }).catch(() => {});
      if (w) w.res(tok.t); else if (!$('#gd').hidden) render();
    }
    else { toast('Login Google dibatalkan' + (p.get('error') ? ' (' + p.get('error') + ')' : '')); if (w) w.rej(new Error('batal')); }
  }
  window.__gdAuth = () => { let q = ''; try { q = BR ? BR.authResult() : ''; } catch (e) {} if (q) done(q); };
  window.__anzoAuth = q => done(q);
  async function token() { return ok() ? tok.t : login(); }
  const email = () => tok && tok.email || '';
  function logout() {
    const t = tok && tok.t; tok = null; LS.set('anzoGdTok', null); V.path = [{ id: 'root', name: 'Drive Saya' }]; LS.set('anzoGdPath', V.path);
    if (t) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).catch(() => {});
  }
  async function switchAccount() { logout(); return login(); }
  async function api(url, opt = {}, again) {
    const t = await token();
    const r = await fetch(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + t } });
    if (r.status === 401 && !again) { tok = null; LS.set('anzoGdTok', null); return api(url, opt, true); }
    if (!r.ok) { let m = ''; try { m = (await r.json()).error.message; } catch (e) {} throw new Error('Drive ' + r.status + (m ? ': ' + m : '')); }
    return r;
  }
  const FIELDS = 'nextPageToken,files(id,name,mimeType,modifiedTime,size,starred,parents,shortcutDetails,thumbnailLink)';
  async function query(q, orderBy) {
    let out = [], pt = '';
    do {
      const j = await (await api('https://www.googleapis.com/drive/v3/files?' + new URLSearchParams({ q, fields: FIELDS, pageSize: '500', orderBy: orderBy || 'folder,name', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', ...(pt ? { pageToken: pt } : {}) }))).json();
      out = out.concat(j.files || []); pt = j.nextPageToken;
    } while (pt && out.length < 2000);
    return out.map(f => { const sc = f.mimeType === GDS && f.shortcutDetails; const m = sc ? sc.targetMimeType : f.mimeType;
      return { id: sc ? sc.targetId : f.id, name: f.name, mime: m, dir: m === GDF, size: f.size != null ? +f.size : -1, mod: Date.parse(f.modifiedTime) || 0, parent: (f.parents || [])[0] || 'root', thumb: f.thumbnailLink || '' }; })
      .filter(f => f.dir || f.mime === 'application/pdf' || /^image\//.test(f.mime));
  }
  async function download(it) {
    const r = await api('https://www.googleapis.com/drive/v3/files/' + it.id + '?alt=media&supportsAllDrives=true');
    const tot = +r.headers.get('content-length') || it.size || 0, rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; busy(`Mengunduh ${it.name}… ${(got / 1048576).toFixed(1)} MB${tot > 0 ? ' / ' + (tot / 1048576).toFixed(1) + ' MB' : ''}`); }
    return new Blob(parts, { type: it.mime });
  }
  async function upload(t, blob) {
    const mime = blob.type || 'application/pdf', meta = t.id ? {} : { name: t.name, parents: [t.parent || 'root'] };
    const u = t.id ? 'https://www.googleapis.com/upload/drive/v3/files/' + t.id + '?uploadType=resumable&supportsAllDrives=true&fields=id,name,parents' : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,parents';
    const r = await api(u, { method: t.id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(blob.size) }, body: JSON.stringify(meta) });
    const loc = r.headers.get('Location'); if (!loc) throw new Error('Drive tidak memberi alamat unggah');
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest(); x.open('PUT', loc); x.setRequestHeader('Content-Type', mime);
      x.upload.onprogress = e => { if (e.lengthComputable) busy(`Mengunggah ke Drive… ${Math.round(e.loaded / e.total * 100)}%`); };
      x.onload = () => { if (x.status >= 200 && x.status < 300) { try { res(JSON.parse(x.responseText)); } catch (e) { res({ id: t.id, name: t.name }); } } else rej(new Error('Unggah gagal (' + x.status + ')')); };
      x.onerror = () => rej(new Error('Koneksi terputus saat mengunggah')); x.send(blob);
    });
  }

  /* ---- penjelajah folder ---- */
  const V = { tab: 'my', path: LS.get('anzoGdPath', [{ id: 'root', name: 'Drive Saya' }]), q: '', mode: 'open', onPick: null, onFolder: null, filter: 'all' };
  function open({ mode = 'open', filter = 'all', onPick = null, onFolder = null } = {}) {
    Object.assign(V, { mode, filter, onPick, onFolder }); $('#gd').hidden = false;
    $('#gdTitle').textContent = mode === 'folder' ? 'Pilih folder Google Drive' : 'Google Drive';
    $('#gdHere').hidden = mode !== 'folder'; render();
  }
  function close() { $('#gd').hidden = true; }
  const cur = () => V.path[V.path.length - 1];
  async function render() {
    const list = $('#gdList'); $$('#gdTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === V.tab));
    const ac = $('#gdAcct'); ac.hidden = !ok();
    if (ok()) $('#gdEmail').textContent = email() ? '👤 ' + email() : '👤 Akun Google terhubung';
    const crumbs = $('#gdCrumbs');
    crumbs.innerHTML = V.tab === 'my' && !V.q ? V.path.map((p, i) => `<button data-i="${i}">${esc(p.name)}</button>`).join('<span>›</span>') : `<span>${esc({ shared: 'Dibagikan dengan saya', star: 'Berbintang', recent: 'Terbaru' }[V.tab] || 'Hasil cari')}</span>`;
    if (!ok() && !wait) { list.innerHTML = `<div class="gd-empty"><p>Masuk ke Google Drive untuk membuka folder dan file PDF.</p><button class="btn pri" id="gdIn">Masuk Google</button></div>`; $('#gdIn').onclick = () => login().then(render).catch(() => {}); return; }
    list.innerHTML = '<div class="gd-empty"><span class="spin"></span></div>';
    try {
      let q, ord;
      const typ = V.filter === 'pdf' ? ` and (mimeType='${GDF}' or mimeType='${GDS}' or mimeType='application/pdf')` : V.filter === 'img' ? ` and (mimeType='${GDF}' or mimeType='${GDS}' or mimeType contains 'image/')` : '';
      if (V.q) { q = `name contains '${V.q.replace(/['\\]/g, '\\$&')}' and trashed=false`; ord = 'modifiedTime desc'; }
      else if (V.tab === 'shared') q = 'sharedWithMe and trashed=false';
      else if (V.tab === 'star') q = 'starred and trashed=false';
      else if (V.tab === 'recent') { q = `trashed=false and mimeType!='${GDF}'`; ord = 'modifiedTime desc'; }
      else q = `'${cur().id}' in parents and trashed=false`;
      let files = await query(q + (V.mode === 'folder' ? ` and (mimeType='${GDF}' or mimeType='${GDS}')` : typ), ord);
      if (V.mode === 'folder') files = files.filter(f => f.dir);
      if (V.tab === 'recent' && !V.q) files = files.slice(0, 80);
      if (!files.length) { list.innerHTML = `<div class="gd-empty">${V.mode === 'folder' ? 'Tidak ada subfolder.' : 'Folder ini kosong (hanya PDF, gambar, dan folder yang ditampilkan).'}</div>`; return; }
      list.innerHTML = '';
      for (const f of files) {
        const b = document.createElement('button'); b.className = 'gd-item';
        b.innerHTML = `<i>${f.dir ? '📁' : f.mime === 'application/pdf' ? '📄' : '🖼'}</i><span><b></b><small></small></span>`;
        b.querySelector('b').textContent = f.name;
        b.querySelector('small').textContent = f.dir ? 'Folder' : `${f.size > 0 ? fmtSize(f.size) + ' · ' : ''}${fmtDate(f.mod)}`;
        b.onclick = () => f.dir ? enter(f) : pick(f);
        list.append(b);
      }
    } catch (e) { list.innerHTML = `<div class="gd-empty">${esc(e.message)}</div>`; }
  }
  function enter(f) { if (V.tab !== 'my' || V.q) { V.tab = 'my'; V.q = ''; $('#gdQ').value = ''; V.path = [{ id: 'root', name: 'Drive Saya' }]; } V.path.push({ id: f.id, name: f.name }); LS.set('anzoGdPath', V.path); render(); }
  async function pick(f) { if (V.mode === 'folder') return; close(); try { const blob = await download(f); busy(); if (V.onPick) await V.onPick(f, blob); } catch (e) { busy(); toast('Gagal mengunduh: ' + e.message, 4500); } }
  function bind() {
    $('#gdClose').onclick = close;
    $('#gdTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; V.tab = b.dataset.t; V.q = ''; $('#gdQ').value = ''; render(); };
    $('#gdCrumbs').onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; V.path = V.path.slice(0, +b.dataset.i + 1); LS.set('anzoGdPath', V.path); render(); };
    let qt; $('#gdQ').oninput = e => { clearTimeout(qt); qt = setTimeout(() => { V.q = e.target.value.trim(); render(); }, 400); };
    $('#gdHere').onclick = () => { const f = V.tab === 'my' && !V.q ? cur() : null; if (!f) { toast('Buka folder lewat tab "Drive Saya"'); return; } close(); if (V.onFolder) V.onFolder(f); };
    $('#gdOut').onclick = () => { logout(); render(); toast('Keluar dari Google Drive'); };
    $('#gdSwitch').onclick = () => { switchAccount().then(render).catch(() => render()); render(); };
  }
  return { open, close, upload, download, bind, email, switchAccount, isOpen: () => !$('#gd').hidden };
})();

/* ---------------- OpenAI (edit gambar langsung) ---------------- */
const AI_MODELS = [['gpt-image-2.5-sunburst', 'Sunburst — paling presisi untuk edit (disarankan)'], ['gpt-image-2.5-flare', 'Flare — lebih cepat'], ['gpt-image-2', 'GPT Image 2'], ['chatgpt-image-latest', 'Sama dengan ChatGPT']];
const AI = {
  get: () => LS.get('anzo-openai', {}) || {},
  key: () => (AI.get().key || '').trim(),
  model: () => AI.get().model || AI_MODELS[0][0],
  quality: () => AI.get().quality || 'high',
  set(v) { LS.set('anzo-openai', { ...AI.get(), ...v }); }
};
function aiSettings() {
  return openSheet((c, close) => {
    const cur = AI.get();
    c.innerHTML = `<h3>Pengaturan AI (OpenAI)</h3>
      <p>API key hanya disimpan di perangkat ini (browser / APK), tidak masuk ke repo, PDF, atau Google Drive.</p>
      <form class="f"><label>API key OpenAI<input type="password" id="aiKey" placeholder="sk-..." autocomplete="off" spellcheck="false"></label>
      <label>Model<select id="aiModel">${AI_MODELS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></label>
      <label>Kualitas<select id="aiQ"><option value="high">Tinggi</option><option value="medium">Sedang (lebih murah)</option><option value="low">Rendah (paling murah)</option></select></label>
      <p id="aiMsg"></p>
      <div class="acts"><button type="button" class="btn danger" id="aiDel">Hapus kunci</button><button type="button" class="btn" id="aiTest">Tes kunci</button><button class="btn pri">Simpan</button></div></form>`;
    const k = c.querySelector('#aiKey'); k.value = cur.key || ''; c.querySelector('#aiModel').value = AI.model(); c.querySelector('#aiQ').value = AI.quality();
    const msg = t => { c.querySelector('#aiMsg').textContent = t; };
    c.querySelector('#aiTest').onclick = async () => {
      msg('Mengecek…');
      try { const r = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: 'Bearer ' + k.value.trim() } });
        msg(r.ok ? '✓ Kunci valid.' : r.status === 401 ? '✗ Kunci salah atau sudah dicabut.' : '✗ OpenAI menjawab ' + r.status); }
      catch (e) { msg('✗ Tidak bisa menghubungi OpenAI: ' + e.message); }
    };
    c.querySelector('#aiDel').onclick = () => { LS.set('anzo-openai', null); toast('API key dihapus dari perangkat ini'); close(null); renderProps(); };
    c.querySelector('form').onsubmit = e => { e.preventDefault(); AI.set({ key: k.value.trim(), model: c.querySelector('#aiModel').value, quality: c.querySelector('#aiQ').value }); toast(k.value.trim() ? 'Pengaturan AI disimpan' : 'API key kosong'); close(true); renderProps(); };
  });
}
/** kirim gambar halaman + prompt ke OpenAI, hasilnya PNG */
async function aiEditImage(pg, onTick) {
  const key = AI.key(); if (!key) throw new Error('API key OpenAI belum dipasang');
  const img = await toPng(await flatten(curV(pg)));                      // tanpa nomor halaman, PNG tanpa kompresi
  const fd = new FormData();
  fd.append('model', AI.model()); fd.append('prompt', buildPrompt(pg)); fd.append('image', new File([img], 'halaman.png', { type: 'image/png' }));
  fd.append('size', 'auto'); fd.append('quality', AI.quality()); fd.append('output_format', 'png'); fd.append('n', '1');
  const t0 = Date.now(); const tick = setInterval(() => onTick && onTick(Math.round((Date.now() - t0) / 1000)), 1000);
  try {
    const r = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || 'OpenAI menjawab ' + r.status);
    const d = j.data && j.data[0]; if (!d) throw new Error('OpenAI tidak mengirim gambar');
    if (d.b64_json) return b64ToBlob(d.b64_json, 'image/png');
    if (d.url) return (await fetch(d.url)).blob();
    throw new Error('Format jawaban OpenAI tidak dikenal');
  } finally { clearInterval(tick); }
}
async function aiEditFlow(pg, inEditor) {
  if (!AI.key()) { await aiSettings(); if (!AI.key()) return; }
  if (!(pg.note || '').trim()) { toast('Tulis dulu perubahannya di kolom Revisi AI'); return; }
  if (inEditor) await saveEdit();
  try {
    busy('Mengirim ke OpenAI…');
    const b = await aiEditImage(pg, s => busy(`AI sedang mengedit ${pg.name}… ${s} detik`));
    busy();
    if (inEditor && ED.pg && ED.pg.id === pg.id) await addVersionInEditor(b, 'AI'); else await addVersion(pg, b, 'AI');
  } catch (e) { busy(); toast('AI gagal: ' + e.message, 7000); }
}
async function aiBatch() {
  const p = STATE.proj; if (!AI.key()) { await aiSettings(); if (!AI.key()) return; }
  const pages = (await getPages(p)).filter(pg => (pg.note || '').trim() && !pg.done);
  if (!pages.length) { toast('Tidak ada halaman dengan catatan revisi (yang belum Selesai)'); return; }
  if (!await confirmBox('Edit semua dengan AI?', `${pages.length} halaman yang punya catatan revisi akan dikirim ke OpenAI satu per satu. Tiap gambar memakai saldo API Anda. Hasilnya jadi versi baru, versi lama tetap ada.`, 'Mulai', false)) return;
  let ok = 0;
  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i];
    try { const b = await aiEditImage(pg, s => busy(`AI ${i + 1}/${pages.length}: ${pg.name}… ${s} detik`)); busy(); await addVersion(pg, b, 'AI'); ok++; }
    catch (e) { busy(); toast(`${pg.name}: ${e.message}`, 6000); if (/key|401|billing|quota/i.test(e.message)) break; }
  }
  busy(); toast(`Selesai: ${ok} dari ${pages.length} halaman diedit AI`, 5000); renderProject();
}

/* ---------------- routing ---------------- */
const STATE = { proj: null };
let unlocked = false;
function show(id) { ['gate', 'projects', 'project', 'editor'].forEach(s => { $('#' + s).hidden = s !== id; }); }
function go(h) { if (location.hash !== h) location.hash = h; else route(); }
async function route() {
  if (!unlocked) { show('gate'); return; }
  const h = location.hash;
  try {
    if (h.startsWith('#e-')) await openEditor(h.slice(3));
    else if (h.startsWith('#p-')) await openProject(h.slice(3));
    else { await closeEditor(); await renderProjects(); }
  } catch (e) { console.error(e); busy(); toast('Terjadi kesalahan: ' + e.message, 5000); }
}
window.addEventListener('hashchange', route);
window.__apkBack = () => {
  if (SHEET_CLOSE) { SHEET_CLOSE(null); return 'handled'; }
  if (GD.isOpen()) { GD.close(); return 'handled'; }
  if (!$('#editor').hidden && STATE.proj) { go('#p-' + STATE.proj.id); return 'handled'; }
  if (!$('#project').hidden) { go('#'); return 'handled'; }
  return 'exit';
};

/* ---------------- gerbang password ---------------- */
async function sha(s) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return s === 'qqqq' ? PASS_HASH : 'x'; }
}
function bindGate() {
  $('#gateForm').onsubmit = async e => {
    e.preventDefault();
    if (await sha($('#gatePass').value) === PASS_HASH) {
      unlocked = true; $('#gateErr').hidden = true; $('#gatePass').value = '';
      if ($('#gateRemember').checked) LS.set('anzo-unlock', PASS_HASH); else { try { sessionStorage.setItem('anzo-unlock', PASS_HASH); } catch (x) {} }
      route();
    } else { $('#gateErr').hidden = false; $('#gatePass').select(); }
  };
  $('#lockBtn').onclick = () => { LS.set('anzo-unlock', null); try { sessionStorage.removeItem('anzo-unlock'); } catch (x) {} unlocked = false; show('gate'); };
}

/* ---------------- layar: daftar projek ---------------- */
async function renderProjects() {
  show('projects');
  const ps = (await DB.all('projects')).sort((a, b) => b.updated - a.updated);
  $('#projEmpty').hidden = ps.length > 0;
  const list = $('#projList'); list.innerHTML = '';
  for (const p of ps) {
    const first = p.pages[0] && await DB.get('pages', p.pages[0]);
    const turl = first ? await thumbUrl(first.thumbId) : '';
    const el = document.createElement('div'); el.className = 'proj';
    el.innerHTML = `<button class="open">${turl ? `<img alt="" src="${turl}">` : '<div class="ph"></div>'}<div><b></b><span></span></div></button><button class="icon" aria-label="Menu projek">⋯</button>`;
    el.querySelector('b').textContent = p.name;
    el.querySelector('span').textContent = `${p.pages.length} halaman · ${p.gd ? '☁ ' : ''}${p.fileName || 'belum disimpan'} · ${fmtDate(p.updated)}${p.dirty ? ' · belum disimpan' : ''}`;
    el.querySelector('.open').onclick = () => go('#p-' + p.id);
    el.querySelector('.icon').onclick = () => projMenu(p);
    list.append(el);
  }
}
async function openPdfFlow() {
  try {
    if (BR) {
      const info = await apkPick('open', '', 'application/pdf'); if (!info) return;
      busy('Membaca PDF…'); const b = await apkRead(info.token);
      const proj = await importPdf(new Uint8Array(await b.arrayBuffer()), info.name || 'dokumen.pdf', { apkUri: info.uri }); go('#p-' + proj.id);
    } else if (window.showOpenFilePicker) {
      let hs; try { hs = await showOpenFilePicker({ types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); } catch (e) { return; }
      const f = await hs[0].getFile(); const proj = await importPdf(new Uint8Array(await f.arrayBuffer()), f.name, { handle: hs[0] }); go('#p-' + proj.id);
    } else $('#filePdf').click();
  } catch (e) { busy(); toast('Gagal membuka PDF: ' + e.message, 5000); }
}
function openFromDrive() {
  GD.open({ mode: 'open', filter: 'pdf', onPick: async (f, blob) => {
    if (f.mime !== 'application/pdf') { await newProjectFromImages([blob], f.name.replace(/\.[^.]+$/, '')); return; }
    const proj = await importPdf(new Uint8Array(await blob.arrayBuffer()), f.name, { gd: { id: f.id, name: f.name, parent: f.parent, email: GD.email() } }); go('#p-' + proj.id);
  } });
}
async function newProjectFromImages(blobs, name) {
  name = name || await ask('Nama projek baru', 'Projek baru', { ok: 'Buat' }); if (!name) return;
  busy('Membuat projek…');
  const proj = { id: uid(), name, fileName: safeName(name) + '.pdf', pdfBlobId: null, pages: [], created: Date.now(), updated: Date.now(), dirty: true };
  let i = 0; for (const b of blobs) { const pg = await newPage(proj, b, `Halaman ${++i}`); proj.pages.push(pg.id); }
  await saveProj(proj); busy(); go('#p-' + proj.id);
}
function projMenu(p) {
  menu(p.name, [
    { label: 'Buka', fn: () => go('#p-' + p.id) },
    { label: 'Ganti nama projek', fn: async () => { const n = await ask('Nama projek', p.name); if (n) { p.name = n; await saveProj(p); renderProjects(); } } },
    { label: 'Simpan PDF', sub: p.gd ? 'Menimpa file di Google Drive' : 'Menimpa file PDF-nya', fn: () => saveProject(p) },
    { label: 'Hapus projek dari aplikasi', sub: 'File PDF aslinya tidak ikut terhapus', danger: true, fn: async () => {
      if (!await confirmBox('Hapus projek?', `"${p.name}" akan dihapus dari aplikasi ini. File PDF aslinya tetap ada.`)) return;
      busy('Menghapus…'); for (const pg of await getPages(p)) await deletePageData(pg); if (p.pdfBlobId) DB.del('blobs', p.pdfBlobId); DB.del('handles', p.id); await DB.del('projects', p.id); busy(); renderProjects(); } }
  ]);
}

/* ---------------- layar: halaman projek ---------------- */
async function openProject(id) {
  await closeEditor();
  const p = await DB.get('projects', id); if (!p) { go('#'); return; }
  STATE.proj = p; show('project'); await renderProject();
}
async function renderProject() {
  const p = STATE.proj; $('#projTitle').textContent = p.name;
  const pages = await getPages(p);
  const dirty = p.dirty || !p.pdfBlobId || pages.some(pageDirty);
  $('#projSave').textContent = dirty ? 'Simpan •' : 'Simpan';
  $('#projInfo').textContent = `${pages.length} halaman · ${p.gd ? 'Google Drive: ' : 'File: '}${p.fileName}${dirty ? ' · ada perubahan belum disimpan' : ' · tersimpan'}`;
  const g = $('#pageGrid'); g.innerHTML = '';
  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i]; const el = document.createElement('div'); el.className = 'pg';
    const tags = [pageDirty(pg) ? '<span class="tag ed">Diubah</span>' : '', pg.versions.length > 1 ? `<span class="tag">${pg.versions.length} versi</span>` : '', pg.done ? '<span class="tag ok">Selesai</span>' : ''].join('');
    el.innerHTML = `<div class="tw"><button class="thumb" aria-label="Edit"><img alt="" src="${await thumbUrl(pg.thumbId)}"></button><span class="num">#${i + 1}</span><div class="tags">${tags}</div></div><div class="meta"><b></b><button class="icon" aria-label="Menu halaman">⋯</button></div><div class="pg-acts"><button data-pa="copy">⧉ Salin</button><button data-pa="paste">📋 Tempel</button><button data-pa="pick">📁 Ambil</button></div>`;
    el.querySelector('[data-pa="copy"]').onclick = () => copyVersionImage(curV(pg), pg.name, pg);
    el.querySelector('[data-pa="paste"]').onclick = () => pasteButton(b => addVersion(pg, b, 'Revisi'));
    el.querySelector('[data-pa="pick"]').onclick = () => { PICK_PAGE = pg; $('#fileRev').click(); };
    el.querySelector('b').textContent = pg.name;
    el.querySelector('.thumb').onclick = () => go('#e-' + pg.id);
    el.querySelector('.icon').onclick = () => pageMenu(pg, i, pages.length);
    g.append(el);
  }
}
async function movePage(pg, to) {
  const p = STATE.proj, a = p.pages; const from = a.indexOf(pg.id); if (from < 0) return;
  to = Math.max(0, Math.min(a.length - 1, to)); if (to === from) return;
  a.splice(from, 1); a.splice(to, 0, pg.id); p.dirty = true; await saveProj(p); renderProject();
}
function pageMenu(pg, i, n) {
  const p = STATE.proj;
  menu(`${i + 1}. ${pg.name}`, [
    { label: 'Edit halaman', fn: () => go('#e-' + pg.id) },
    { label: 'Ganti nama halaman', fn: async () => { const v = await ask('Nama halaman', pg.name); if (v) { pg.name = v; await savePage(pg); p.dirty = true; await saveProj(p); renderProject(); } } },
    { label: 'Tempel gambar dari clipboard', sub: 'Jadi versi baru halaman ini (mis. hasil ChatGPT)', fn: () => pasteButton(b => addVersion(pg, b, 'Revisi')) },
    { label: 'Duplikat halaman', fn: async () => { busy('Menduplikat…'); await duplicatePage(p, pg); busy(); renderProject(); } },
    i > 0 && { label: '← Pindah ke depan', fn: () => movePage(pg, i - 1) },
    i < n - 1 && { label: 'Pindah ke belakang →', fn: () => movePage(pg, i + 1) },
    n > 2 && { label: 'Pindah ke posisi…', fn: async () => { const v = await ask(`Pindah ke posisi (1–${n})`, String(i + 1), { type: 'number', ok: 'Pindah' }); if (v) movePage(pg, (+v || 1) - 1); } },
    { label: pg.done ? 'Tandai belum selesai' : 'Tandai selesai', fn: async () => { pg.done = !pg.done; await savePage(pg); p.dirty = true; await saveProj(p); renderProject(); } },
    { label: 'Simpan gambar halaman', fn: () => exportPageImage(pg) },
    { label: 'Hapus halaman', danger: true, fn: async () => {
      if (p.pages.length <= 1) { toast('Projek minimal punya 1 halaman'); return; }
      if (!await confirmBox('Hapus halaman?', `"${pg.name}" akan dihapus dari projek. Perubahan baru masuk ke PDF saat Simpan.`)) return;
      p.pages = p.pages.filter(x => x !== pg.id); p.dirty = true; await saveProj(p); await deletePageData(pg); renderProject(); } }
  ]);
}
async function addVersion(pg, blob, base = 'Revisi') {
  const { w, h } = await imgSize(blob);
  const n = pg.versions.filter(v => v.name.startsWith(base)).length + 1;
  pg.versions.push({ id: uid(), name: `${base} ${n}`, blobId: await putBlob(blob), w, h, edit: null, fromAI: true });
  pg.active = pg.versions.length - 1; await refreshThumb(pg);
  toast(`Versi "${base} ${n}" ditambahkan ke ${pg.name}`);
  if (!$('#project').hidden) renderProject();
}
async function addPagesFromBlobs(blobs, label) {
  const p = STATE.proj; busy('Menambah halaman…');
  for (const b of blobs) { const pg = await newPage(p, b, nextPageName(p)); p.pages.push(pg.id); }
  p.dirty = true; await saveProj(p); busy(); toast(`${blobs.length} halaman ${label ? label.toLowerCase() : 'ditambahkan'}`); renderProject();
}
async function addPageFlow() {
  const p = STATE.proj;
  menu('Tambah halaman', [
    { label: 'Tempel dari clipboard', sub: 'Gambar yang Anda salin (mis. dari ChatGPT)', fn: () => pasteButton(b => addPagesFromBlobs([b], 'Ditempel')) },
    { label: 'Dari galeri / file gambar', sub: 'Bisa pilih beberapa sekaligus', fn: () => $('#fileImgs').click() },
    { label: 'Dari Google Drive', sub: 'Gambar atau PDF', fn: () => GD.open({ filter: 'all', onPick: async (f, blob) => f.mime === 'application/pdf' ? addPagesFromPdf(blob) : addPagesFromBlobs([blob]) }) },
    { label: 'Dari PDF lain', sub: 'Semua halamannya ditambahkan', fn: () => { PDF_ADD = true; $('#filePdf').click(); } },
    { label: 'Halaman putih kosong', fn: async () => {
      const pages = await getPages(p); const r = pages[0] ? curV(pages[0]) : { w: 1240, h: 1754 };
      const pg = await newPage(p, await whiteBlob(r.w, r.h), nextPageName(p), pages[0] && pages[0].ptW ? { ptW: pages[0].ptW, ptH: pages[0].ptH } : {});
      p.pages.push(pg.id); p.dirty = true; await saveProj(p); renderProject(); } }
  ]);
}
let PDF_ADD = false;
async function addPagesFromPdf(blob) {
  const p = STATE.proj; busy('Membaca PDF…');
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  for (let i = 1; i <= pdf.numPages; i++) { busy(`Menambah halaman ${i} dari ${pdf.numPages}…`); const page = await pdf.getPage(i); const r = await renderPdfPage(page); const pg = await newPage(p, r.blob, nextPageName(p), { ptW: r.ptW, ptH: r.ptH }); p.pages.push(pg.id); }
  pdf.destroy(); p.dirty = true; await saveProj(p); busy(); renderProject();
}
async function exportPageImage(pg) {
  busy('Menyiapkan gambar…'); const b = await pageImage(pg); busy();
  const ext = /jpe?g/.test(b.type) ? 'jpg' : 'png';
  try { await saveBlobAs(b, `${safeName(STATE.proj.name)} - ${safeName(pg.name)}.${ext}`); } catch (e) { toast('Gagal menyimpan: ' + e.message); }
}
function projMoreMenu() {
  const p = STATE.proj, q = quality();
  menu(p.name, [
    { label: 'Ganti nama projek', fn: async () => { const n = await ask('Nama projek', p.name); if (n) { p.name = n; await saveProj(p); renderProject(); } } },
    { label: 'Ganti nama file PDF', sub: p.fileName, fn: async () => { let n = await ask('Nama file PDF', p.fileName); if (n) { if (!/\.pdf$/i.test(n)) n += '.pdf'; p.fileName = n; await saveProj(p); renderProject(); } } },
    { label: `Nomor halaman di gambar: ${stampOn(p) ? 'Aktif' : 'Mati'}`, sub: 'Tulisan #1, #2… kecil putih di kanan atas', fn: async () => { p.stamp = !stampOn(p); p.dirty = true; await saveProj(p); renderProject(); toast('Nomor halaman ' + (p.stamp ? 'aktif' : 'dimatikan')); } },
    { label: 'Simpan sebagai file baru…', fn: () => saveProject(p, { asNew: true }) },
    { label: 'Simpan ke folder Google Drive…', fn: () => GD.open({ mode: 'folder', onFolder: f => saveProject(p, { toDrive: f }) }) },
    { label: `Kualitas gambar: ${q >= 0.9 ? 'Tinggi' : q >= 0.8 ? 'Sedang' : 'Kecil'}`, sub: 'Untuk halaman yang diedit. Halaman lain tetap utuh.', fn: () => menu('Kualitas gambar saat simpan', [
      { label: 'Tinggi (92%)', sub: 'File paling besar', fn: () => { LS.set('anzo-q', 0.92); toast('Kualitas: Tinggi'); } },
      { label: 'Sedang (82%)', sub: 'Disarankan', fn: () => { LS.set('anzo-q', 0.82); toast('Kualitas: Sedang'); } },
      { label: 'Kecil (70%)', sub: 'File paling ringan', fn: () => { LS.set('anzo-q', 0.7); toast('Kualitas: Kecil'); } }]) },
    { label: '✨ Edit semua halaman dengan AI', sub: 'Halaman yang punya catatan revisi & belum Selesai', fn: aiBatch },
    { label: '⚙ Pengaturan AI (API key OpenAI)', sub: AI.key() ? 'Terpasang · ' + AI.model() : 'Belum dipasang', fn: aiSettings },
    { label: 'Salin semua prompt revisi', fn: async () => {
      const pages = (await getPages(p)).filter(pg => pg.note.trim());
      if (!pages.length) { toast('Belum ada catatan revisi'); return; }
      toast(await copyText(pages.map(pg => `=== ${pg.name} ===\n` + buildPrompt(pg)).join('\n\n')) ? `${pages.length} prompt tersalin` : 'Gagal menyalin'); } }
  ]);
}

/* ---------------- prompt ChatGPT ---------------- */
function buildPrompt(pg) {
  const lines = (pg.note || '').trim().split(/\n+/).filter(Boolean).map(x => '- ' + x.replace(/^[-•]\s*/, ''));
  const who = pg.target === 'Keduanya' ? 'semua bagian/model' : 'model ' + pg.target.toLowerCase() + ' saja';
  return `Edit gambar terlampir. Ini halaman "${pg.name}" dari projek "${STATE.proj ? STATE.proj.name : ''}" (desain seragam ANZO Uniform).

Perubahan (berlaku untuk ${who}):
${lines.join('\n') || '- (tulis perubahan)'}

Aturan:
- Ubah HANYA yang saya sebutkan. Semua yang lain tetap persis sama: model (wajah, pose), latar, logo, tulisan, dan tata letak.
- Kalau gambar berisi foto model dan gambar tampak desain (depan, belakang, samping), terapkan perubahan yang sama secara konsisten di semuanya.${pg.marks ? '\n- Coretan, lingkaran, panah, dan tulisan petunjuk pada gambar hanyalah penanda lokasi perubahan. Hapus semua tanda itu dari hasil akhir.' : ''}
- Hasilkan 1 gambar dengan rasio dan ukuran yang sama seperti aslinya.`;
}

/* =========================================================
   EDITOR
   ========================================================= */
const ED = { c: null, pg: null, v: null, base: null, baseUrl: null, tool: 'select', color: '#d71920', width: 6, fill: false, font: 'Archivo', undo: [], redo: [], loading: false, saveT: null, draft: null, pinch: null, snap: true, adj: { b: 0, c: 0, s: 0, h: 0 }, flipX: false, flipY: false, thumbDirty: false, pickTargets: [] };

async function openEditor(pageId) {
  await closeEditor();
  const pg = await DB.get('pages', pageId); if (!pg) { go('#'); return; }
  if (!STATE.proj || STATE.proj.id !== pg.projectId) STATE.proj = await DB.get('projects', pg.projectId);
  show('editor'); ED.pg = pg; await loadVersion();
}
async function closeEditor() {
  if (!ED.c) return;
  if (ED.saveT) await saveEdit();
  const pg = ED.pg;
  ED.c.dispose(); ED.c = null; ED.pg = null; ED.draft = null; $('#props').innerHTML = '';
  if (ED.baseUrl) { URL.revokeObjectURL(ED.baseUrl); ED.baseUrl = null; }
  if (ED.thumbDirty && pg) { ED.thumbDirty = false; await refreshThumb(pg); }
}
function setEdTitle() { const i = STATE.proj ? STATE.proj.pages.indexOf(ED.pg.id) : -1; $('#edTitle').textContent = (i >= 0 ? `#${i + 1} · ` : '') + ED.pg.name; }
function renderVersionSelect() {
  const s = $('#edVersion'); const pg = ED.pg;
  s.innerHTML = pg.versions.map((v, i) => `<option value="${i}">${esc(v.name)}${hasEdit(v.edit) ? ' ✎' : ''}</option>`).join('');
  s.value = String(pg.active); s.hidden = pg.versions.length < 2;
}
async function loadVersion() {
  const pg = ED.pg, v = curV(pg); ED.v = v;
  setEdTitle(); renderVersionSelect();
  if (ED.c) { ED.c.dispose(); ED.c = null; }
  const stage = $('#stage'); $$('.canvas-container, canvas', stage).forEach(e => e.remove());
  const el = document.createElement('canvas'); stage.prepend(el);
  const c = new fabric.Canvas(el, { preserveObjectStacking: true, stopContextMenu: true, fireRightClick: false, enableRetinaScaling: true, selectionColor: 'rgba(243,146,0,.12)', selectionBorderColor: '#f39200', targetFindTolerance: 10 });
  ED.c = c; ED.loading = true;
  const e = v.edit || {}; ED.adj = { b: 0, c: 0, s: 0, h: 0, ...(e.adj || {}) }; ED.flipX = !!e.flipX; ED.flipY = !!e.flipY;
  ED.width = Math.max(2, Math.round(v.w / 200));
  if (ED.baseUrl) URL.revokeObjectURL(ED.baseUrl);
  ED.baseUrl = URL.createObjectURL(await getBlob(v.blobId));
  const img = await loadFImg(ED.baseUrl); ED.base = img; applyBase(img, { adj: ED.adj, flipX: ED.flipX, flipY: ED.flipY }); c.setBackgroundImage(img);
  await new Promise(r => requestAnimationFrame(r)); fitView();
  (await enliven(e.objects)).forEach(o => { c.add(o); lockApply(o); });
  c.renderAll(); ED.loading = false;
  ED.undo = [JSON.stringify(stateOf())]; ED.redo = []; updUndo();
  bindCanvas(c); setTool('select');
}
function fitView() {
  const c = ED.c; if (!c) return; const st = $('#stage'); const W = st.clientWidth, H = st.clientHeight; if (!W || !H) return;
  c.setDimensions({ width: W, height: H }); const v = ED.v; const z = Math.min(W / v.w, H / v.h) * 0.92;
  c.setViewportTransform([z, 0, 0, z, (W - v.w * z) / 2, (H - v.h * z) / 2]); c.requestRenderAll();
}
function stateOf() { return { objects: ED.c.getObjects().filter(o => !o.isDraft).map(ser), adj: { ...ED.adj }, flipX: ED.flipX, flipY: ED.flipY }; }
function commit() {
  if (ED.loading || !ED.c) return;
  const s = JSON.stringify(stateOf()); if (s === ED.undo[ED.undo.length - 1]) return;
  ED.undo.push(s); if (ED.undo.length > 80) ED.undo.shift(); ED.redo = []; updUndo(); scheduleSave();
}
function scheduleSave() { clearTimeout(ED.saveT); ED.saveT = setTimeout(saveEdit, 500); }
async function saveEdit() {
  clearTimeout(ED.saveT); ED.saveT = null; if (!ED.pg || !ED.c) return;
  const st = stateOf(); ED.v.edit = hasEdit(st) ? st : null; renderVersionSelect();
  await savePage(ED.pg); ED.thumbDirty = true;
}
function updUndo() { $('#edUndo').disabled = ED.undo.length < 2; $('#edRedo').disabled = !ED.redo.length; }
async function restore(s) {
  const st = JSON.parse(s), c = ED.c; ED.loading = true;
  c.discardActiveObject(); c.getObjects().slice().forEach(o => c.remove(o));
  ED.adj = { ...st.adj }; ED.flipX = st.flipX; ED.flipY = st.flipY; applyBase(ED.base, st);
  (await enliven(st.objects)).forEach(o => { c.add(o); lockApply(o); });
  c.requestRenderAll(); ED.loading = false; updUndo(); scheduleSave(); renderProps();
}
async function undo() { if (ED.undo.length < 2) return; ED.redo.push(ED.undo.pop()); await restore(ED.undo[ED.undo.length - 1]); }
async function redo() { if (!ED.redo.length) return; const s = ED.redo.pop(); ED.undo.push(s); await restore(s); }

const xy = e => { const t = e.touches && e.touches[0] || e.changedTouches && e.changedTouches[0] || e; return { x: t.clientX, y: t.clientY }; };
function bindCanvas(c) {
  c.on('object:added', e => { if (!ED.loading && !e.target.isDraft && !c.isDrawingMode) commit(); });
  c.on('object:removed', e => { if (!ED.loading && !e.target.isDraft) commit(); });
  c.on('object:modified', () => { commit(); renderProps(); });
  c.on('path:created', e => { e.path.set({ nm: 'Kuas', strokeUniform: true }); commit(); });
  c.on('selection:created', renderProps); c.on('selection:updated', renderProps); c.on('selection:cleared', renderProps);
  c.on('after:render', () => { // nomor halaman (hanya tampilan, bukan lapisan)
    if (!ED.pg || !stampOn(STATE.proj)) return; const n = pageNum(ED.pg); if (!n) return;
    const ctx = c.contextContainer, r = c.getRetinaScaling(), v = c.viewportTransform;
    ctx.save(); ctx.setTransform(v[0] * r, v[1] * r, v[2] * r, v[3] * r, v[4] * r, v[5] * r); drawStampCtx(ctx, ED.v.w, ED.v.h, n); ctx.restore();
  });
  c.on('mouse:down', onDown); c.on('mouse:move', onMove); c.on('mouse:up', onUp);
  c.on('mouse:wheel', o => { const e = o.e; let z = c.getZoom() * Math.pow(0.999, e.deltaY); z = Math.min(20, Math.max(0.05, z)); c.zoomToPoint({ x: e.offsetX, y: e.offsetY }, z); e.preventDefault(); e.stopPropagation(); });
}
function snapPt(x0, y0, x, y) {
  if (!ED.snap) return { x, y };
  const a = Math.atan2(y - y0, x - x0), d = Math.hypot(x - x0, y - y0), st = Math.PI / 4;
  const r = Math.round(a / st) * st; return Math.abs(r - a) < 0.12 ? { x: x0 + d * Math.cos(r), y: y0 + d * Math.sin(r) } : { x, y };
}
function arrowD(x1, y1, x2, y2, w) {
  const a = Math.atan2(y2 - y1, x2 - x1), hl = Math.max(16, w * 4), s = 0.5;
  return `M ${x1} ${y1} L ${x2} ${y2} M ${x2 - hl * Math.cos(a - s)} ${y2 - hl * Math.sin(a - s)} L ${x2} ${y2} L ${x2 - hl * Math.cos(a + s)} ${y2 - hl * Math.sin(a + s)}`;
}
function drawStyle() {
  return { stroke: ED.fill ? null : ED.color, strokeWidth: ED.fill ? 0 : ED.width, fill: ED.fill ? ED.color : 'transparent', strokeUniform: true, isDraft: true, selectable: false, evented: false, objectCaching: false };
}
function onDown(o) {
  if (ED.pinch) return; const c = ED.c, e = o.e, p = c.getPointer(e), t = ED.tool;
  if (t === 'pan' || ED.spacePan) { ED.panLast = xy(e); if (ED.spacePan) c.setCursor('grabbing'); return; }
  if (t === 'text') { addText(p); return; }
  if (t === 'pick') { pickColor(e); return; }
  if (!['line', 'arrow', 'rect', 'ellipse', 'crop'].includes(t)) return;
  if (t === 'crop' && ED.draft && ED.draft.obj) { c.remove(ED.draft.obj); }
  const d = { t, x: p.x, y: p.y, obj: null };
  const line = { stroke: ED.color, strokeWidth: ED.width, strokeLineCap: 'round', strokeLineJoin: 'round', fill: '', strokeUniform: true, isDraft: true, selectable: false, evented: false, objectCaching: false };
  if (t === 'line') d.obj = new fabric.Line([p.x, p.y, p.x, p.y], { ...line, nm: 'Garis' });
  else if (t === 'arrow') d.obj = new fabric.Path(arrowD(p.x, p.y, p.x + 1, p.y, ED.width), { ...line, nm: 'Panah', arrow: true });
  else if (t === 'rect') d.obj = new fabric.Rect({ left: p.x, top: p.y, width: 1, height: 1, ...drawStyle(), nm: 'Kotak' });
  else if (t === 'ellipse') d.obj = new fabric.Ellipse({ left: p.x, top: p.y, rx: 1, ry: 1, ...drawStyle(), nm: 'Lingkaran' });
  else d.obj = new fabric.Rect({ left: p.x, top: p.y, width: 1, height: 1, fill: 'rgba(243,146,0,.15)', stroke: '#f39200', strokeWidth: 2, strokeUniform: true, strokeDashArray: [10, 6], isDraft: true, selectable: false, evented: false, objectCaching: false });
  ED.draft = d; c.add(d.obj);
}
function onMove(o) {
  const c = ED.c, e = o.e;
  if ((ED.tool === 'pan' || ED.spacePan) && ED.panLast && !ED.pinch) { const q = xy(e); c.relativePan(new fabric.Point(q.x - ED.panLast.x, q.y - ED.panLast.y)); ED.panLast = q; return; }
  const d = ED.draft; if (!d || !d.obj || ED.pinch || d.done) return;
  let p = c.getPointer(e);
  if (d.t === 'line') { p = snapPt(d.x, d.y, p.x, p.y); d.obj.set({ x2: p.x, y2: p.y }); }
  else if (d.t === 'arrow') { p = snapPt(d.x, d.y, p.x, p.y); const n = new fabric.Path(arrowD(d.x, d.y, p.x, p.y, ED.width), { ...d.obj.toObject(['nm', 'arrow', 'isDraft']), path: undefined, left: undefined, top: undefined, width: undefined, height: undefined, pathOffset: undefined, isDraft: true, selectable: false, evented: false, objectCaching: false }); c.remove(d.obj); d.obj = n; c.add(n); d.end = p; }
  else if (d.t === 'ellipse') d.obj.set({ left: Math.min(d.x, p.x), top: Math.min(d.y, p.y), rx: Math.abs(p.x - d.x) / 2, ry: Math.abs(p.y - d.y) / 2 });
  else d.obj.set({ left: Math.min(d.x, p.x), top: Math.min(d.y, p.y), width: Math.abs(p.x - d.x), height: Math.abs(p.y - d.y) });
  d.obj.setCoords(); c.requestRenderAll();
}
function onUp() {
  if (ED.tool === 'pan' || ED.spacePan || ED.panLast) { ED.panLast = null; if (ED.spacePan) ED.c.setCursor('grab'); return; }
  const d = ED.draft, c = ED.c; if (!d || !d.obj || d.done) return;
  const b = d.obj.getBoundingRect(true, true);
  if (Math.max(b.width, b.height) < 6) { c.remove(d.obj); ED.draft = null; return; }
  if (d.t === 'crop') { d.done = true; renderProps(); return; }
  d.obj.set({ isDraft: false, selectable: true, evented: true, objectCaching: true }); delete d.obj.isDraft; d.obj.setCoords();
  ED.draft = null; commit(); setTool('select'); c.setActiveObject(d.obj); c.requestRenderAll(); renderProps();
}
function cancelDraft() { if (ED.draft && ED.draft.obj) ED.c.remove(ED.draft.obj); ED.draft = null; }
async function addText(p) {
  const t = await ask('Tambah teks', '', { ok: 'Tambah', multiline: true }); if (!t) return;
  await document.fonts.load(`700 40px "${ED.font}"`).catch(() => {});
  const o = new fabric.IText(t, { left: p.x, top: p.y, originX: 'center', originY: 'center', fontFamily: ED.font, fontSize: Math.round(ED.v.w * 0.045), fill: ED.color, fontWeight: 700, textAlign: 'center', nm: 'Teks' });
  ED.c.add(o); setTool('select'); ED.c.setActiveObject(o); ED.c.requestRenderAll(); renderProps();
}
async function addImageLayer(blob) {
  const id = await putBlob(blob); const url = URL.createObjectURL(blob);
  try {
    const img = await loadFImg(url); const s = Math.min(1, (ED.v.w * 0.5) / img.width, (ED.v.h * 0.5) / img.height);
    img.set({ left: ED.v.w / 2, top: ED.v.h / 2, originX: 'center', originY: 'center', scaleX: s, scaleY: s, blobId: id, nm: 'Gambar' });
    ED.c.add(img); setTool('select'); ED.c.setActiveObject(img); ED.c.requestRenderAll(); renderProps();
  } catch (e) { toast(e.message); }
}
function pickColor(e) {
  const c = ED.c; c.renderAll(); const pt = c.getPointer(e, true); const r = c.getRetinaScaling();
  const d = c.getContext().getImageData(Math.round(pt.x * r), Math.round(pt.y * r), 1, 1).data;
  const hex = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
  const targets = ED.pickTargets || []; setTool('select');
  if (targets.length) { const sel = targets.length > 1 ? new fabric.ActiveSelection(targets, { canvas: c }) : targets[0]; c.setActiveObject(sel); }
  setColor(hex); toast('Warna diambil: ' + hex);
}
function toolFlags(t) {
  const c = ED.c, drawing = ['text', 'line', 'arrow', 'rect', 'ellipse', 'pick', 'crop', 'pan'].includes(t);
  c.isDrawingMode = t === 'brush';
  c.selection = !drawing && t !== 'brush'; c.skipTargetFind = drawing;
  c.defaultCursor = c.hoverCursor = t === 'pan' ? 'grab' : drawing ? 'crosshair' : 'default';
  if (!drawing) c.hoverCursor = 'move';
  return drawing;
}
/* tahan Spasi + klik kiri = geser gambar (seperti Photoshop) */
function spacePan(on) {
  const c = ED.c; if (!c || ED.spacePan === on) return; ED.spacePan = on; ED.panLast = null;
  if (on) {
    if (ED.draft && !ED.draft.done) cancelDraft();
    if (c.isDrawingMode) { c.isDrawingMode = false; c.clearContext(c.contextTop); }
    ED.spaceSel = c.getActiveObject() || null;
    c.selection = false; c.skipTargetFind = true; c.defaultCursor = c.hoverCursor = 'grab'; c.setCursor('grab');
  } else {
    toolFlags(ED.tool); c.setCursor(c.defaultCursor);
    if (ED.spaceSel && !c.getActiveObject() && c.getObjects().includes(ED.spaceSel)) { c.setActiveObject(ED.spaceSel); c.requestRenderAll(); }
    ED.spaceSel = null;
  }
}
function setTool(t) {
  const c = ED.c; if (!c) return;
  if (t === 'image') { $('#fileImg').click(); return; }
  if (t === 'paste') { pasteButton(pastedInEditor); return; }
  if (t === 'copy') { copyImageToClipboard(); return; }
  if (t === 'pickrev') { PICK_PAGE = null; $('#fileRev').click(); return; }
  if (ED.draft && t !== ED.tool) cancelDraft();
  if (t === 'pick') ED.pickTargets = c.getActiveObjects();
  ED.tool = t; $$('#tools button').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  const drawing = toolFlags(t);
  if (t === 'brush') { const br = new fabric.PencilBrush(c); br.color = ED.color; br.width = ED.width; br.decimate = 2; c.freeDrawingBrush = br; }
  if (drawing || t === 'brush') c.discardActiveObject();
  c.requestRenderAll(); renderProps();
}
function mainColor(o) { if (!o) return ED.color; if (/text/.test(o.type)) return o.fill; if ((o.type === 'rect' || o.type === 'ellipse') && o.fill && o.fill !== 'transparent') return o.fill; return o.stroke || ED.color; }
function colorTargets(objs, col) {
  objs.forEach(o => {
    if (/text/.test(o.type)) o.set('fill', col);
    else if (o.type === 'image') {}
    else if ((o.type === 'rect' || o.type === 'ellipse') && o.fill && o.fill !== 'transparent') o.set('fill', col);
    else o.set('stroke', col);
  });
}
function setColor(col) {
  ED.color = col; const objs = ED.tool === 'select' ? ED.c.getActiveObjects() : [];
  if (objs.length) { colorTargets(objs, col); ED.c.requestRenderAll(); commit(); }
  if (ED.c.isDrawingMode) ED.c.freeDrawingBrush.color = col;
  renderProps();
}
function sw(cur) { return `<div class="sw">${SW.map(c => `<button data-color="${c}" style="background:${c}" class="${String(cur).toLowerCase() === c ? 'on' : ''}" aria-label="Warna ${c}"></button>`).join('')}<input type="color" data-colorin value="${/^#[0-9a-f]{6}$/i.test(cur) ? cur : '#d71920'}" aria-label="Warna lain"></div>`; }
const rng = (k, label, v, min, max, step = 1) => `<div class="row"><span class="lbl">${label}</span><input type="range" data-r="${k}" min="${min}" max="${max}" step="${step}" value="${v}"><span data-rv="${k}">${v}</span></div>`;

function renderProps() {
  const P = $('#props'); if (!ED.c) { P.innerHTML = ''; return; }
  const t = ED.tool, sel = ED.c.getActiveObjects(), one = sel.length === 1 ? sel[0] : null;
  let h = '';
  if (t === 'adjust') {
    h = `<h4>Sesuaikan gambar dasar</h4>${rng('adj.b', 'Kecerahan', ED.adj.b, -100, 100)}${rng('adj.c', 'Kontras', ED.adj.c, -100, 100)}${rng('adj.s', 'Saturasi', ED.adj.s, -100, 100)}${rng('adj.h', 'Rona warna', ED.adj.h, -180, 180)}
    <div class="row"><button class="btn" data-a="flipX">⇋ Balik kiri-kanan</button><button class="btn" data-a="flipY">⇵ Balik atas-bawah</button><button class="btn" data-a="rot">↻ Putar 90°</button><button class="btn" data-a="adjReset">Reset</button></div>
    <p class="hint">Putar 90° membuat versi baru; versi lama tetap ada di pilihan versi.</p>`;
  } else if (t === 'crop') {
    h = ED.draft && ED.draft.done ? `<h4>Crop</h4><div class="row"><button class="btn pri" data-a="cropApply">Terapkan crop</button><button class="btn" data-a="cropCancel">Batal</button></div><p class="hint">Hasil crop jadi versi baru. Tarik lagi untuk mengulang kotak.</p>`
      : `<h4>Crop</h4><p class="hint">Tarik kotak di atas gambar untuk memilih area yang dipertahankan.</p>`;
  } else if (t === 'layers') {
    const objs = ED.c.getObjects().filter(o => !o.isDraft).slice().reverse();
    h = `<h4>Lapisan (${objs.length})</h4>` + objs.map(o => { const i = ED.c.getObjects().indexOf(o); return `<div class="layer${sel.includes(o) ? ' sel' : ''}"><b data-l="sel" data-i="${i}">${esc(o.nm || o.type)}${/text/.test(o.type) ? ': ' + esc(String(o.text).slice(0, 24)) : ''}</b><button class="icon" data-l="vis" data-i="${i}" aria-label="Tampil/sembunyi">${o.visible === false ? '🚫' : '👁'}</button><button class="icon" data-l="lock" data-i="${i}" aria-label="Kunci">${o.locked ? '🔒' : '🔓'}</button><button class="icon" data-l="up" data-i="${i}" aria-label="Naik">↑</button><button class="icon" data-l="down" data-i="${i}" aria-label="Turun">↓</button><button class="icon" data-l="del" data-i="${i}" aria-label="Hapus">✕</button></div>`; }).join('')
      + `<div class="layer"><b>Gambar dasar halaman</b></div>${objs.length ? '<div class="row"><button class="btn danger" data-a="clearAll">Hapus semua lapisan</button></div>' : ''}`;
  } else if (t === 'ai') {
    const pg = ED.pg;
    h = `<h4>Revisi AI (ChatGPT)</h4><div class="row"><span class="lbl">Untuk</span><div class="chips">${['Wanita', 'Pria', 'Keduanya'].map(x => `<button data-tg="${x}" class="${pg.target === x ? 'on' : ''}">${x === 'Keduanya' ? 'Semua' : x}</button>`).join('')}</div></div>
    <textarea data-ai="note" placeholder="Satu baris = satu perubahan. Contoh: ubah jas jadi biru navy">${esc(pg.note)}</textarea>
    <label class="chk"><input type="checkbox" data-ai="marks" ${pg.marks ? 'checked' : ''}> Gambar berisi coretan/tanda petunjuk</label>
    <div class="row"><button class="btn pri" data-a="aiRun">✨ Edit dengan AI langsung</button><button class="btn" data-a="aiSet">⚙ ${AI.key() ? 'Pengaturan AI' : 'Pasang API key'}</button></div>
    <p class="hint">${AI.key() ? `Pakai API key OpenAI Anda (model ${esc(AI.model())}). Hasilnya jadi versi baru, versi lama tetap ada.` : 'Belum ada API key. Tanpa API key, pakai cara manual di bawah (kirim ke ChatGPT lalu tempel hasilnya).'}</p>
    <div class="row"><button class="btn" data-a="aiShare">Kirim ke ChatGPT</button><button class="btn" data-a="aiImg">Salin gambar</button><button class="btn" data-a="aiTxt">Salin prompt</button><a class="btn" href="https://chatgpt.com/" target="_blank" rel="noopener">Buka ChatGPT ↗</a></div>
    <div class="row"><button class="btn pri" data-a="aiPaste">📋 Tempel hasil dari clipboard</button><button class="btn" data-a="aiUp">Pilih file hasil</button></div>
    <p class="hint">Gambar yang dikirim = versi aktif beserta coretannya. Hasil dari ChatGPT cukup di-copy (tekan lama → Salin), lalu ketuk Tempel. Hasilnya jadi versi baru.</p>`;
  } else if (t === 'select' && sel.length) {
    const o = one, isText = o && /text/.test(o.type), isShape = o && (o.type === 'rect' || o.type === 'ellipse'), isStroke = o && (o.type === 'line' || o.type === 'path' || (isShape && !(o.fill && o.fill !== 'transparent')));
    h = `<h4>${one ? esc(o.nm || o.type) : sel.length + ' objek dipilih'}</h4>`;
    if (isText) {
      h += `<textarea data-p="text" rows="2">${esc(o.text)}</textarea><div class="row"><span class="lbl">Huruf</span><select data-p="fontFamily">${FONTS.map(f => `<option ${f === o.fontFamily ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
      ${rng('fontSize', 'Ukuran', Math.round(o.fontSize), 8, Math.round(ED.v.w / 3))}
      <div class="row"><button class="btn ${o.fontWeight >= 700 || o.fontWeight === 'bold' ? 'on' : ''}" data-a="bold"><b>B</b></button><button class="btn ${o.fontStyle === 'italic' ? 'on' : ''}" data-a="italic"><i>I</i></button><button class="btn ${o.underline ? 'on' : ''}" data-a="underline"><u>U</u></button><button class="btn" data-a="alignL">⯇</button><button class="btn" data-a="alignC">≡</button><button class="btn" data-a="alignR">⯈</button></div>
      ${rng('strokeWidth', 'Tepi', o.strokeWidth || 0, 0, 20)}<div class="row"><span class="lbl">Warna tepi</span><button class="btn" data-a="outlineW">Putih</button><button class="btn" data-a="outlineB">Hitam</button></div>`;
    }
    if (!o || o.type !== 'image') h += sw(mainColor(o || sel[0]));
    if (isStroke) h += rng('strokeWidth', 'Tebal', Math.round(o.strokeWidth), 1, 80);
    if (isShape) h += `<div class="row"><span class="lbl">Bentuk</span><button class="btn ${o.fill && o.fill !== 'transparent' ? '' : 'on'}" data-a="modeLine">Garis</button><button class="btn ${o.fill && o.fill !== 'transparent' ? 'on' : ''}" data-a="modeFill">Isi</button></div>`;
    if (o && o.type === 'rect') h += rng('rx', 'Sudut', Math.round(o.rx || 0), 0, 200);
    if (isStroke) h += `<div class="row"><button class="btn ${o.strokeDashArray ? 'on' : ''}" data-a="dash">Putus-putus</button></div>`;
    if (o && o.type === 'image') { const rc = (o.filters || []).find(f => f.type === 'RemoveColor'); h += rng('rmbg', 'Hapus latar putih', rc ? Math.round(rc.distance * 100) : 0, 0, 60) + `<p class="hint">Untuk logo berlatar putih: geser sampai latarnya hilang.</p>`; }
    h += rng('opacity', 'Transparan', Math.round((o ? o.opacity : 1) * 100), 5, 100);
    h += `<div class="row"><button class="btn" data-a="dup">Duplikat</button><button class="btn" data-a="front">Ke depan</button><button class="btn" data-a="back">Ke belakang</button><button class="btn" data-a="flipObj">Balik</button><button class="btn" data-a="lock">Kunci</button><button class="btn danger" data-a="del">Hapus</button></div>`;
  } else if (t === 'brush' || t === 'line' || t === 'arrow') {
    h = `<h4>${{ brush: 'Kuas', line: 'Garis', arrow: 'Panah' }[t]}</h4>${sw(ED.color)}${rng('w', 'Tebal', ED.width, 1, 80)}${t !== 'brush' ? `<label class="chk"><input type="checkbox" data-snap ${ED.snap ? 'checked' : ''}> Lurus otomatis (0°/45°/90°)</label>` : ''}`;
  } else if (t === 'rect' || t === 'ellipse') {
    h = `<h4>${t === 'rect' ? 'Kotak' : 'Lingkaran'}</h4>${sw(ED.color)}<div class="row"><span class="lbl">Bentuk</span><button class="btn ${ED.fill ? '' : 'on'}" data-a="toolLine">Garis</button><button class="btn ${ED.fill ? 'on' : ''}" data-a="toolFill">Isi</button></div>${rng('w', 'Tebal', ED.width, 1, 80)}`;
  } else if (t === 'text') {
    h = `<h4>Teks</h4><p class="hint">Ketuk gambar di tempat teks akan diletakkan.</p>${sw(ED.color)}<div class="row"><span class="lbl">Huruf</span><select data-font>${FONTS.map(f => `<option ${f === ED.font ? 'selected' : ''}>${f}</option>`).join('')}</select></div>`;
  } else if (t === 'pick') h = `<h4>Pipet</h4><p class="hint">Ketuk gambar untuk mengambil warnanya.${ED.pickTargets.length ? ' Warna langsung dipakai ke objek yang tadi dipilih.' : ''}</p>`;
  else if (t === 'pan') h = `<p class="hint">Geser gambar dengan satu jari. Cubit dua jari untuk zoom.</p>`;
  else h = `<p class="hint">Ketuk objek untuk mengubahnya. Cubit dua jari / scroll mouse untuk zoom. Tahan Spasi + klik kiri untuk menggeser gambar. Ctrl+V / 📋 Tempel untuk menempel gambar.</p>`;
  P.innerHTML = h;
}

function propsInput(e) {
  const c = ED.c, el = e.target, objs = c.getActiveObjects(), o = objs[0], final = e.type === 'change';
  if (el.dataset.colorin !== undefined) { if (final) setColor(el.value); return; }
  if (el.dataset.ai) { const pg = ED.pg; if (el.dataset.ai === 'note') pg.note = el.value; else pg.marks = el.checked; clearTimeout(ED.aiT); ED.aiT = setTimeout(async () => { await savePage(pg); if (STATE.proj) { STATE.proj.dirty = true; saveProj(STATE.proj); } }, 400); return; }
  if (el.dataset.snap !== undefined) { ED.snap = el.checked; return; }
  if (el.dataset.font !== undefined) { ED.font = el.value; return; }
  if (el.dataset.p) {
    if (el.dataset.p === 'fontFamily') { document.fonts.load(`700 40px "${el.value}"`).catch(() => {}).then(() => { objs.forEach(x => x.set('fontFamily', el.value)); ED.font = el.value; c.requestRenderAll(); commit(); }); return; }
    objs.forEach(x => x.set(el.dataset.p, el.value)); c.requestRenderAll(); if (final) commit(); return;
  }
  const k = el.dataset.r; if (!k) return; const v = +el.value; const lab = $(`[data-rv="${k}"]`); if (lab) lab.textContent = v;
  if (k.startsWith('adj.')) { ED.adj[k.slice(4)] = v; if (final) { applyBase(ED.base, { adj: ED.adj, flipX: ED.flipX, flipY: ED.flipY }); c.requestRenderAll(); commit(); } return; }
  if (k === 'w') { ED.width = v; if (c.isDrawingMode) c.freeDrawingBrush.width = v; return; }
  if (!objs.length) return;
  if (k === 'opacity') objs.forEach(x => x.set('opacity', v / 100));
  else if (k === 'rmbg') { if (o && o.type === 'image' && final) { o.filters = (o.filters || []).filter(f => f.type !== 'RemoveColor'); if (v) o.filters.push(new fabric.Image.filters.RemoveColor({ color: '#ffffff', distance: v / 100 })); o.applyFilters(); } }
  else if (k === 'rx') objs.forEach(x => x.set({ rx: v, ry: v }));
  else if (k === 'strokeWidth') objs.forEach(x => { x.set('strokeWidth', v); if (/text/.test(x.type)) x.set({ paintFirst: 'stroke', stroke: x.stroke || '#ffffff', strokeLineJoin: 'round' }); });
  else objs.forEach(x => x.set(k, v));
  c.requestRenderAll(); if (final) commit();
}
async function propsClick(e) {
  const c = ED.c; if (!c) return; const objs = c.getActiveObjects(), o = objs[0];
  const col = e.target.closest('[data-color]'); if (col) { setColor(col.dataset.color); return; }
  const tg = e.target.closest('[data-tg]'); if (tg) { ED.pg.target = tg.dataset.tg; await savePage(ED.pg); renderProps(); return; }
  const l = e.target.closest('[data-l]');
  if (l) {
    const ob = c.getObjects()[+l.dataset.i]; if (!ob) return; const a = l.dataset.l;
    if (a === 'sel') { if (ob.locked) { toast('Lapisan terkunci. Buka kuncinya dulu.'); return; } c.setActiveObject(ob); }
    if (a === 'vis') { ob.visible = ob.visible === false; if (!ob.visible) c.discardActiveObject(); commit(); }
    if (a === 'lock') { ob.locked = !ob.locked; lockApply(ob); if (ob.locked) c.discardActiveObject(); commit(); }
    if (a === 'up') { c.bringForward(ob); commit(); }
    if (a === 'down') { c.sendBackwards(ob); commit(); }
    if (a === 'del') c.remove(ob);
    c.requestRenderAll(); renderProps(); return;
  }
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
  const each = fn => { objs.forEach(fn); c.requestRenderAll(); commit(); renderProps(); };
  switch (a) {
    case 'bold': each(x => x.set('fontWeight', (x.fontWeight >= 700 || x.fontWeight === 'bold') ? 400 : 700)); break;
    case 'italic': each(x => x.set('fontStyle', x.fontStyle === 'italic' ? 'normal' : 'italic')); break;
    case 'underline': each(x => x.set('underline', !x.underline)); break;
    case 'alignL': each(x => x.set('textAlign', 'left')); break;
    case 'alignC': each(x => x.set('textAlign', 'center')); break;
    case 'alignR': each(x => x.set('textAlign', 'right')); break;
    case 'outlineW': each(x => x.set({ stroke: '#ffffff', paintFirst: 'stroke', strokeWidth: x.strokeWidth || 4, strokeLineJoin: 'round' })); break;
    case 'outlineB': each(x => x.set({ stroke: '#000000', paintFirst: 'stroke', strokeWidth: x.strokeWidth || 4, strokeLineJoin: 'round' })); break;
    case 'modeLine': each(x => { const cl = mainColor(x); x.set({ fill: 'transparent', stroke: cl, strokeWidth: ED.width }); }); break;
    case 'modeFill': each(x => { const cl = mainColor(x); x.set({ fill: cl, stroke: null, strokeWidth: 0 }); }); break;
    case 'dash': each(x => x.set('strokeDashArray', x.strokeDashArray ? null : [x.strokeWidth * 3, x.strokeWidth * 2])); break;
    case 'toolLine': ED.fill = false; renderProps(); break;
    case 'toolFill': ED.fill = true; renderProps(); break;
    case 'dup': {
      const clones = await Promise.all(objs.map(x => new Promise(r => x.clone(cl => r(cl), PROPS))));
      c.discardActiveObject(); ED.loading = true;
      clones.forEach(cl => { const ctr = cl.getCenterPoint(); cl.setPositionByOrigin(new fabric.Point(ctr.x + 30, ctr.y + 30), 'center', 'center'); c.add(cl); });
      ED.loading = false; commit(); c.setActiveObject(clones.length > 1 ? new fabric.ActiveSelection(clones, { canvas: c }) : clones[0]); c.requestRenderAll(); break;
    }
    case 'front': objs.forEach(x => c.bringToFront(x)); commit(); break;
    case 'back': objs.forEach(x => c.sendToBack(x)); commit(); break;
    case 'flipObj': each(x => x.set('flipX', !x.flipX)); break;
    case 'lock': objs.forEach(x => { x.locked = true; lockApply(x); }); c.discardActiveObject(); commit(); toast('Dikunci. Buka kuncinya di Lapisan.'); break;
    case 'del': c.discardActiveObject(); ED.loading = true; objs.forEach(x => c.remove(x)); ED.loading = false; commit(); renderProps(); break;
    case 'clearAll': if (await confirmBox('Hapus semua lapisan?', 'Semua teks, garis, gambar, dan coretan di versi ini akan dihapus.')) { ED.loading = true; c.getObjects().slice().forEach(x => c.remove(x)); ED.loading = false; commit(); renderProps(); } break;
    case 'flipX': ED.flipX = !ED.flipX; applyBase(ED.base, { adj: ED.adj, flipX: ED.flipX, flipY: ED.flipY }); c.requestRenderAll(); commit(); break;
    case 'flipY': ED.flipY = !ED.flipY; applyBase(ED.base, { adj: ED.adj, flipX: ED.flipX, flipY: ED.flipY }); c.requestRenderAll(); commit(); break;
    case 'adjReset': ED.adj = { b: 0, c: 0, s: 0, h: 0 }; ED.flipX = ED.flipY = false; applyBase(ED.base, ED); c.requestRenderAll(); commit(); renderProps(); break;
    case 'rot': geometryOp('rot'); break;
    case 'cropCancel': cancelDraft(); setTool('select'); break;
    case 'cropApply': {
      const r = ED.draft.obj, v = ED.v; const x = Math.max(0, Math.round(r.left)), y = Math.max(0, Math.round(r.top));
      const w = Math.min(v.w - x, Math.round(r.width)), h = Math.min(v.h - y, Math.round(r.height));
      if (w < 8 || h < 8) { toast('Area crop di luar gambar'); return; }
      cancelDraft(); geometryOp('crop', { x, y, w, h }); break;
    }
    case 'aiTxt': toast(await copyText(buildPrompt(ED.pg)) ? 'Prompt tersalin' : 'Gagal menyalin prompt'); break;
    case 'aiImg': copyImageToClipboard(); break;
    case 'aiShare': shareToChat(); break;
    case 'aiRun': aiEditFlow(ED.pg, true); break;
    case 'aiSet': aiSettings(); break;
    case 'aiPaste': pasteButton(b2 => addVersionInEditor(b2)); break;
    case 'aiUp': $('#fileRev').click(); break;
  }
}

/* rotasi 90° / crop → versi baru (piksel asli tidak diubah) */
async function geometryOp(kind, rect) {
  await saveEdit(); busy('Memproses…');
  try {
    const v = ED.v, W = v.w, H = v.h; const bm = await createImageBitmap(await getBlob(v.blobId));
    const cv = document.createElement('canvas'); let ctx;
    if (kind === 'rot') { cv.width = H; cv.height = W; ctx = cv.getContext('2d'); ctx.translate(H, 0); ctx.rotate(Math.PI / 2); }
    else { cv.width = rect.w; cv.height = rect.h; ctx = cv.getContext('2d'); ctx.translate(-rect.x, -rect.y); }
    ctx.translate(ED.flipX ? W : 0, ED.flipY ? H : 0); ctx.scale(ED.flipX ? -1 : 1, ED.flipY ? -1 : 1); ctx.drawImage(bm, 0, 0); bm.close && bm.close();
    const out = await canvasToBlob(cv, 'image/png');
    ED.loading = true;
    ED.c.getObjects().forEach(o => { const ctr = o.getCenterPoint(); let nc;
      if (kind === 'rot') { nc = new fabric.Point(H - ctr.y, ctr.x); o.angle = ((o.angle || 0) + 90) % 360; } else nc = new fabric.Point(ctr.x - rect.x, ctr.y - rect.y);
      o.setPositionByOrigin(nc, 'center', 'center'); o.setCoords(); });
    const st = stateOf(); st.flipX = false; st.flipY = false;
    const base = kind === 'rot' ? 'Diputar' : 'Crop'; const n = ED.pg.versions.filter(x => x.name.startsWith(base)).length + 1;
    // versi lama kembali tanpa perubahan posisi objek
    ED.pg.versions.push({ id: uid(), name: `${base} ${n}`, blobId: await putBlob(out), w: cv.width, h: cv.height, edit: hasEdit(st) ? st : null });
    ED.pg.active = ED.pg.versions.length - 1; await savePage(ED.pg); ED.thumbDirty = true;
    busy(); await loadVersion(); toast(`Versi baru "${base} ${n}" dibuat. Versi lama tetap ada.`);
  } catch (e) { busy(); ED.loading = false; toast('Gagal: ' + e.message); }
}
async function addVersionInEditor(blob, base = 'Revisi') {
  await saveEdit(); const pg = ED.pg; const { w, h } = await imgSize(blob);
  const n = pg.versions.filter(v => v.name.startsWith(base)).length + 1;
  pg.versions.push({ id: uid(), name: `${base} ${n}`, blobId: await putBlob(blob), w, h, edit: null, fromAI: true });
  pg.active = pg.versions.length - 1; await savePage(pg); ED.thumbDirty = true;
  await loadVersion(); setTool(base === 'AI' ? 'ai' : 'select'); toast(`Hasil masuk sebagai versi "${base} ${n}"`);
}
function pastedInEditor(blob) {
  menu('Gambar dari clipboard', [
    { label: 'Jadikan versi baru halaman ini', sub: 'Untuk hasil revisi dari ChatGPT', fn: () => addVersionInEditor(blob) },
    { label: 'Tempel sebagai lapisan gambar', sub: 'Mis. logo atau potongan gambar', fn: () => addImageLayer(blob) }
  ]);
}
async function copyVersionImage(v, name, pg) {
  try {
    const p = (pg ? pageImage(pg, v) : flatten(v)).then(toPng); // ClipboardItem dibuat langsung saat ketukan, gambarnya menyusul
    if (BR && BR.copyImage) { busy('Menyalin gambar…'); const b = await p; const tk = BR.temp(safeName(name) + '.png'); const r = await apkWrite(tk, b); busy(); if (r !== 'ok') throw new Error(r); BR.copyImage(tk); toast('Gambar tersalin. Tinggal paste di ChatGPT.'); return; }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': p })]); toast('Gambar tersalin. Tinggal paste di ChatGPT.');
  } catch (e) { busy(); toast('Tidak bisa menyalin gambar di browser ini. Pakai "Kirim ke ChatGPT" atau simpan gambarnya.', 4500); }
}
async function copyImageToClipboard() { if (ED.saveT) { clearTimeout(ED.saveT); ED.saveT = null; const st = stateOf(); ED.v.edit = hasEdit(st) ? st : null; savePage(ED.pg); ED.thumbDirty = true; } copyVersionImage(ED.v, ED.pg.name, ED.pg); }
async function shareToChat() {
  await saveEdit(); const text = buildPrompt(ED.pg);
  const copied = await copyText(text);
  busy('Menyiapkan gambar…'); const blob = await pageImage(ED.pg, ED.v); busy();
  const ext = /jpe?g/.test(blob.type) ? 'jpg' : 'png'; const name = `${safeName(ED.pg.name)}.${ext}`;
  try {
    if (BR && BR.share) { const tk = BR.temp(name); const r = await apkWrite(tk, blob); if (r !== 'ok') throw new Error(r); BR.share(tk, blob.type, text, 'Kirim ke ChatGPT'); }
    else {
      const file = new File([blob], name, { type: blob.type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], text });
      else { toast('Browser ini tidak bisa berbagi file. Pakai Salin gambar + Salin prompt.', 4500); return; }
    }
    if (copied) toast('Prompt juga sudah tersalin. Tempel kalau teksnya tidak ikut.', 4000);
  } catch (e) { if (e.name !== 'AbortError') toast('Gagal berbagi: ' + e.message); }
}
function edMoreMenu() {
  const pg = ED.pg, v = ED.v;
  menu(pg.name, [
    { label: 'Ganti nama halaman', fn: async () => { const n = await ask('Nama halaman', pg.name); if (n) { pg.name = n; await savePage(pg); setEdTitle(); STATE.proj.dirty = true; saveProj(STATE.proj); } } },
    { label: 'Ganti nama versi', sub: v.name, fn: async () => { const n = await ask('Nama versi', v.name); if (n) { v.name = n; await savePage(pg); renderVersionSelect(); } } },
    pg.versions.length > 1 && { label: 'Hapus versi ini', danger: true, fn: async () => {
      if (!await confirmBox('Hapus versi?', `Versi "${v.name}" beserta editnya akan dihapus.`)) return;
      const i = pg.active; pg.versions.splice(i, 1); pg.active = Math.max(0, i - 1); DB.del('blobs', v.blobId); blobIdsOfEdit(v.edit).forEach(id => DB.del('blobs', id));
      await savePage(pg); ED.thumbDirty = true; await loadVersion(); } },
    { label: 'Simpan gambar halaman ini', fn: async () => { await saveEdit(); exportPageImage(pg); } },
    { label: 'Tempel gambar dari clipboard', fn: () => pasteButton(pastedInEditor) },
    { label: 'Simpan PDF projek', sub: 'Menimpa file PDF', fn: async () => { await saveEdit(); saveProject(STATE.proj); } }
  ]);
}

/* pinch-zoom dua jari */
function bindStage() {
  const st = $('#stage');
  const two = e => { const [a, b] = e.touches; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; };
  st.addEventListener('touchstart', e => {
    if (e.touches.length !== 2 || !ED.c) return; e.preventDefault(); e.stopPropagation();
    const c = ED.c; if (ED.draft && !ED.draft.done) cancelDraft();
    if (c.isDrawingMode) { c.isDrawingMode = false; c.clearContext(c.contextTop); }
    const t = two(e); ED.pinch = { d: t.d, z: c.getZoom(), x: t.x, y: t.y };
  }, { capture: true, passive: false });
  st.addEventListener('touchmove', e => {
    if (!ED.pinch || e.touches.length !== 2) return; e.preventDefault(); e.stopPropagation();
    const c = ED.c, t = two(e), r = c.upperCanvasEl.getBoundingClientRect();
    const z = Math.min(20, Math.max(0.05, ED.pinch.z * t.d / ED.pinch.d));
    c.zoomToPoint(new fabric.Point(t.x - r.left, t.y - r.top), z);
    c.relativePan(new fabric.Point(t.x - ED.pinch.x, t.y - ED.pinch.y)); ED.pinch.x = t.x; ED.pinch.y = t.y; c.requestRenderAll();
  }, { capture: true, passive: false });
  const end = e => { if (ED.pinch && e.touches.length < 2) { ED.pinch = null; if (ED.tool === 'brush' && ED.c) ED.c.isDrawingMode = true; } };
  st.addEventListener('touchend', end, { capture: true }); st.addEventListener('touchcancel', end, { capture: true });
  new ResizeObserver(() => { if (ED.c) { ED.c.setDimensions({ width: st.clientWidth, height: st.clientHeight }); ED.c.requestRenderAll(); } }).observe(st);
  $('.zoom', st).onclick = e => {
    const b = e.target.closest('[data-zoom]'); if (!b || !ED.c) return; const c = ED.c, k = b.dataset.zoom;
    if (k === 'fit') { fitView(); return; }
    const z = Math.min(20, Math.max(0.05, c.getZoom() * (k === 'in' ? 1.25 : 0.8))); c.zoomToPoint(new fabric.Point(st.clientWidth / 2, st.clientHeight / 2), z);
  };
}

/* ---------------- pasang UI ---------------- */
function bindUI() {
  bindGate();
  $('#openPdfBtn').onclick = openPdfFlow;
  $('#aiSetBtn').onclick = aiSettings;
  $('#openDriveBtn').onclick = openFromDrive;
  $('#newBlankBtn').onclick = () => menu('Projek baru dari gambar', [
    { label: 'Tempel dari clipboard', fn: () => pasteButton(b => newProjectFromImages([b])) },
    { label: 'Pilih gambar dari galeri / file', fn: () => { NEWPROJ_IMGS = true; $('#fileImgs').click(); } }
  ]);
  $('#filePdf').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { if (PDF_ADD && STATE.proj && !$('#project').hidden) { PDF_ADD = false; await addPagesFromPdf(f); } else { PDF_ADD = false; const proj = await importPdf(new Uint8Array(await f.arrayBuffer()), f.name); go('#p-' + proj.id); } }
    catch (x) { busy(); toast('Gagal membuka PDF: ' + x.message, 5000); }
  };
  $('#fileImgs').onchange = async e => {
    const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return;
    if (NEWPROJ_IMGS) { NEWPROJ_IMGS = false; newProjectFromImages(fs); } else addPagesFromBlobs(fs);
  };
  $('#fileImg').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const b = isPdf(f) ? await pdfFileToImage(f, true) : f; if (b) addImageLayer(b); } catch (x) { busy(); toast('Gagal membaca file: ' + x.message); } };
  $('#fileRev').onchange = async e => { let f = e.target.files[0]; e.target.value = ''; const pg = PICK_PAGE; PICK_PAGE = null; if (!f) return;
    try { if (isPdf(f)) { f = await pdfFileToImage(f, false); if (!f) return; } } catch (x) { busy(); toast('Gagal membaca PDF: ' + x.message); return; }
    if (pg && $('#editor').hidden) addVersion(pg, f, 'Revisi'); else if (ED.pg) addVersionInEditor(f); };
  $('#projBack').onclick = () => go('#');
  $('#projTitle').onclick = async () => { const p = STATE.proj; const n = await ask('Nama projek', p.name); if (n) { p.name = n; await saveProj(p); renderProject(); } };
  $('#projSave').onclick = () => saveProject(STATE.proj);
  $('#projMore').onclick = projMoreMenu;
  $('#addPageBtn').onclick = addPageFlow;
  $('#edBack').onclick = () => go('#p-' + STATE.proj.id);
  $('#edTitle').onclick = async () => { const pg = ED.pg; const n = await ask('Nama halaman', pg.name); if (n) { pg.name = n; await savePage(pg); setEdTitle(); STATE.proj.dirty = true; saveProj(STATE.proj); } };
  $('#edVersion').onchange = async e => { const vi = +e.target.value; await saveEdit(); ED.pg.active = vi; await savePage(ED.pg); ED.thumbDirty = true; await loadVersion(); };
  $('#edUndo').onclick = undo; $('#edRedo').onclick = redo; $('#edMore').onclick = edMoreMenu;
  $('#tools').onclick = e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); };
  $('#props').addEventListener('input', propsInput); $('#props').addEventListener('change', propsInput); $('#props').addEventListener('click', propsClick);
  bindStage(); GD.bind();
  document.addEventListener('keydown', e => {
    if ($('#editor').hidden || !ED.c || e.target.closest('input,textarea,select')) return;
    const a = ED.c.getActiveObject(); if (a && a.isEditing) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) spacePan(true); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && a) { e.preventDefault(); ED.c.getActiveObjects().forEach(x => ED.c.remove(x)); ED.c.discardActiveObject(); ED.c.requestRenderAll(); }
  });
  document.addEventListener('keyup', e => { if (e.code === 'Space' && ED.spacePan) { e.preventDefault(); spacePan(false); } });
  window.addEventListener('blur', () => { if (ED.spacePan) spacePan(false); });
  window.addEventListener('beforeunload', () => { if (ED.saveT) saveEdit(); });
}
let NEWPROJ_IMGS = false, PICK_PAGE = null;

/* file dari aplikasi lain (APK "Buka dengan") */
async function apkIncoming() {
  if (!BR || !BR.incoming) return; const s = BR.incoming(); if (!s) return;
  try { const info = JSON.parse(s); busy('Membaca file…'); const b = await apkRead(info.token);
    if (/\.pdf$/i.test(info.name || '') || b.type === 'application/pdf') { const proj = await importPdf(new Uint8Array(await b.arrayBuffer()), info.name || 'dokumen.pdf', { apkUri: info.uri }); go('#p-' + proj.id); }
    else { busy(); if (STATE.proj && !$('#project').hidden) addPagesFromBlobs([b]); else newProjectFromImages([b]); } }
  catch (e) { busy(); toast('Gagal membuka file: ' + e.message); }
}
window.__anzoIncoming = apkIncoming;

/* ---------------- mulai ---------------- */
(async function init() {
  bindUI();
  if (APK) $('#lockBtn').hidden = true;
  let apkV = ''; try { apkV = BR && BR.version ? ' · APK ' + BR.version() : ''; } catch (e) {}
  $$('.ver').forEach(el => { el.textContent = `ANZO Studio Revisi · versi ${APP_VERSION} (${APP_DATE})${apkV}`; });
  let ss = null; try { ss = sessionStorage.getItem('anzo-unlock'); } catch (e) {}
  unlocked = APK || LS.get('anzo-unlock') === PASS_HASH || ss === PASS_HASH;
  try { db = await openDB(); } catch (e) { toast('Penyimpanan browser tidak tersedia (mode samaran?). Data tidak bisa disimpan.', 8000); return; }
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
  // kembali dari login Google di browser (tanpa popup)
  if (location.hash.startsWith('#gdauth')) { const q = location.hash.slice(8); history.replaceState(null, '', location.pathname + location.search); window.__anzoAuth(q); }
  await route();
  if (BR) { setTimeout(apkIncoming, 300); setTimeout(window.__gdAuth, 800); }
})();
})();
