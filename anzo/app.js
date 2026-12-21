/* ANZO Studio Revisi — projek = file PDF; edit tiap halaman; simpan menimpa PDF.
   Penyimpanan lokal: IndexedDB (projects, pages, blobs, handles). */
'use strict';
(() => {
const APP_VERSION = '2.7';          // naikkan setiap ada perubahan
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
const sigOf = p => { const v = curV(p); return v.id + (v.origBlobId ? ':' + v.blobId : '') + '|' + (hasEdit(v.edit) ? hashStr(JSON.stringify(v.edit)) : '0'); };
const pageDirty = p => p.savedSig !== sigOf(p);
const quality = () => LS.get('anzo-q', 0.82);

/* ---------------- fabric ---------------- */
fabric.filterBackend = new fabric.Canvas2dFilterBackend();
// layar HP sangat tajam (DPR 3) membuat kanvas menggambar 9x piksel; batasi supaya ringan
fabric.devicePixelRatio = Math.min(window.devicePixelRatio || 1, /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 1.5 : 2);
Object.assign(fabric.Object.prototype, { transparentCorners: false, cornerColor: '#f39200', cornerStrokeColor: '#fff', borderColor: '#f39200', cornerStyle: 'circle', cornerSize: 16, touchCornerSize: 40, padding: 4, borderScaleFactor: 2 });
const PROPS = ['blobId', 'nm', 'locked', 'arrow', 'ghost'];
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
  const fams = new Set((objs || []).filter(o => o.fontFamily).map(o => `${o.fontStyle === 'italic' ? 'italic ' : ''}${o.fontWeight || 400} 40px ${/[,'"]/.test(o.fontFamily) ? o.fontFamily : '"' + o.fontFamily + '"'}`));
  await Promise.all([...fams].map(f => document.fonts.load(f).catch(() => {})));
}
async function enliven(objs) {
  if (!objs || !objs.length) return [];
  await loadFonts(objs);
  const prep = (await Promise.all(objs.map(async o => {
    if (o.type === 'image') { if (!o.blobId) return o.src ? o : null; const b = await getBlob(o.blobId); return b ? { ...o, src: URL.createObjectURL(b) } : null; }
    return o;
  }))).filter(Boolean);
  return new Promise(res => fabric.util.enlivenObjects(prep, list => res(list.filter(Boolean))));
}
function ser(o) { const j = o.toObject(PROPS); if (j.type === 'image' && o.blobId) j.src = ''; return j; }
function lockApply(o) { const l = !!o.locked || !!o.ghost; o.selectable = !l; o.evented = !l; }

/** gambar akhir sebuah versi (gambar dasar + semua edit). Tanpa edit = file asli apa adanya. */
async function flatten(v, type = 'image/png', q, multOverride) {
  const base = await getBlob(v.blobId);
  if (!hasEdit(v.edit) && v.kind !== 'vector') return base;
  const mult = multOverride || (v.kind === 'vector' ? 3 : 1);   // halaman vektor (satuan pt) dirender ±216 dpi
  const sc = new fabric.StaticCanvas(document.createElement('canvas'), { width: v.w, height: v.h, enableRetinaScaling: false });
  if (type === 'image/jpeg') sc.backgroundColor = '#fff';
  const url = URL.createObjectURL(base);
  try {
    const img = await loadFImg(url); applyBase(img, v.edit); sc.setBackgroundImage(img);
    (await enliven(v.edit.objects)).forEach(o => sc.add(o));
    sc.renderAll();
    const el = sc.toCanvasElement(mult);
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
  const cv = curV(pg); const b = await flatten(cv, 'image/png', undefined, cv.kind === 'vector' ? Math.min(1, 420 / cv.w) : undefined); const old = pg.thumbId;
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

/* ---------------- PDF vektor → objek yang bisa diedit ---------------- */
const VFONTS = [['Arimo, Arial, Helvetica, sans-serif', 'Arial'], ["'Arial Narrow', 'Roboto Condensed', Arimo, sans-serif", 'Arial Narrow'], ["'Myriad Pro', 'PT Sans', Arimo, sans-serif", 'Myriad Pro'], ["'Times New Roman', Tinos, serif", 'Times New Roman']];
const vIsCol = v => typeof v === 'string' && !!v && v !== 'none' && v !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(v);
const vHex = v => { if (!vIsCol(v)) return null; try { return '#' + new fabric.Color(v).toHex().toLowerCase(); } catch (e) { return null; } };
function vFont(name) {
  name = String(name || '').replace(/^[A-Z]{6}\+/, ''); const n = name.toLowerCase();
  const bold = /bold|black|heavy|semibold|demi/.test(n), italic = /italic|oblique/.test(n); let fam = VFONTS[0][0], narrow = false;
  if (/narrow|condensed|cond\b|compressed/.test(n)) narrow = true;
  else if (/myriad|segoe|ptsans|pt sans|calibri|frutiger/.test(n)) fam = VFONTS[2][0];
  else if (/times|georgia|garamond|minion|serif/.test(n) && !/sans/.test(n)) fam = VFONTS[3][0];
  return { fam, bold, italic, narrow };
}
async function isVectorPage(page) {
  try { const ops = await page.getOperatorList(), O = pdfjsLib.OPS; let paths = 0, texts = 0, imgs = 0;
    ops.fnArray.forEach(f => { if (f === O.constructPath) paths++; else if (f === O.showText || f === O.showSpacedText) texts++; else if (f === O.paintImageXObject || f === O.paintInlineImageXObject) imgs++; });
    return texts > 0 || paths > 3; } catch (e) { return false; }
}
async function pageToObjects(page) {
  const vp = page.getViewport({ scale: 1 }); const ops = await page.getOperatorList();
  const g = new pdfjsLib.SVGGraphics(page.commonObjs, page.objs, true); g.embedFonts = false;
  const svg = await g.getSVG(ops, vp);
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-99999px;top:0;width:10px;height:10px;overflow:hidden'; document.body.append(host); host.append(svg);
  await Promise.all(['400 20px Arimo', '700 20px Arimo', 'italic 400 20px Arimo', 'italic 700 20px Arimo', '400 20px "PT Sans"', '700 20px "PT Sans"', '400 20px Tinos'].map(f => document.fonts.load(f).catch(() => {})));
  const spans = [...svg.querySelectorAll('tspan')].map(t => { const m = t.getCTM(); const xs = (t.getAttribute('x') || '0').trim().split(/\s+/).map(Number); const p = new DOMPoint(xs[0], +t.getAttribute('y') || 0).matrixTransform(m); return { x: p.x, y: p.y, fill: t.getAttribute('fill') || '#000' }; });
  const mctx = document.createElement('canvas').getContext('2d'); const texts = [];
  const tc = await page.getTextContent();
  for (const it of tc.items) {
    const str = it.str; if (!str || !str.trim()) continue;
    const m = pdfjsLib.Util.transform(vp.transform, it.transform), size = Math.hypot(m[2], m[3]); if (!size) continue;
    const ang = Math.atan2(m[1], m[0]) * 180 / Math.PI, px = m[4], py = m[5];
    let fo = vFont(''); try { const f = page.commonObjs.get(it.fontName); fo = vFont(f && f.name); } catch (e) {}
    let fill = '#000000', bd = 1e9; for (const sp of spans) { const d = Math.hypot(sp.x - px, sp.y - py); if (d < bd) { bd = d; fill = sp.fill; } } if (bd > size * 2) fill = '#000000';
    mctx.font = `${fo.italic ? 'italic ' : ''}${fo.bold ? 700 : 400} ${size}px ${fo.fam}`;
    const nat = mctx.measureText(str).width, target = it.width; let cs = 0, scaleX = 1;
    if (fo.narrow) scaleX = Math.min(1.2, Math.max(0.5, target / (nat || 1)));
    else if (str.length > 1) { cs = (target - nat) / (str.length - 1) / size * 1000; if (!isFinite(cs) || Math.abs(cs) > 1500) cs = 0; }
    const r = ang * Math.PI / 180, off = 0.908 * size;
    texts.push(new fabric.IText(str, { left: px + Math.sin(r) * off, top: py - Math.cos(r) * off, originX: 'left', originY: 'top', fontSize: size, angle: ang, fill, fontFamily: fo.fam, fontWeight: fo.bold ? 700 : 400, fontStyle: fo.italic ? 'italic' : 'normal', charSpacing: cs, scaleX, lineHeight: 1, nm: 'Teks' }));
  }
  svg.querySelectorAll('text').forEach(t => t.remove());
  const str = new XMLSerializer().serializeToString(svg); host.remove();
  const objs = await new Promise(res => fabric.loadSVGFromString(str, o => res((o || []).filter(Boolean))));
  objs.forEach(o => { o.nm = o.type === 'image' ? 'Gambar' : 'Bentuk';
    if (o.type !== 'image' && !vIsCol(o.fill) && !(o.fill && typeof o.fill === 'object') && !(vIsCol(o.stroke) && o.strokeWidth)) { o.ghost = true; o.nm = 'Bentuk tak terlihat'; } });
  return { w: vp.width, h: vp.height, objects: objs.concat(texts).map(ser) };
}
/** versi vektor: latar putih seukuran halaman (pt) + objek vektor sebagai lapisan */
async function makeVectorVersion(objects, ptW, ptH, name) {
  const w = Math.round(ptW), h = Math.round(ptH);
  return { id: uid(), name: name || 'Vektor', kind: 'vector', blobId: await putBlob(await whiteBlob(w, h)), w, h, edit: { objects, adj: { b: 0, c: 0, s: 0, h: 0 }, flipX: false, flipY: false } };
}
async function vectorPageBytes(pg, v) {
  await needSvgPdf();
  const sc = new fabric.StaticCanvas(document.createElement('canvas'), { width: v.w, height: v.h, enableRetinaScaling: false });
  (await enliven(v.edit && v.edit.objects)).forEach(o => { if (o.visible !== false) sc.add(o); });
  const svgStr = sc.toSVG({ width: v.w, height: v.h, viewBox: { x: 0, y: 0, width: v.w, height: v.h } }); sc.dispose();
  const el = new DOMParser().parseFromString(svgStr, 'image/svg+xml').documentElement;
  const W = pg.ptW || v.w, H = pg.ptH || v.h;
  const doc = new jspdf.jsPDF({ orientation: W > H ? 'l' : 'p', unit: 'pt', format: [W, H], compress: true });
  await doc.svg(el, { x: 0, y: 0, width: W, height: H });
  return new Uint8Array(doc.output('arraybuffer'));
}

/* ---------------- baca PDF ---------------- */
/* library berat dimuat saat diperlukan saja (buka / simpan PDF), supaya aplikasi cepat terbuka */
const LIBS = { pdfjs: 'lib/pdf.min.js', pdflib: 'lib/pdf-lib.min.js', jspdf: 'lib/jspdf.umd.min.js', svg2pdf: 'lib/svg2pdf.umd.min.js' };
const libP = {};
function lib(k) { return libP[k] || (libP[k] = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = LIBS[k] + '?v=' + APP_VERSION; sc.onload = res; sc.onerror = () => { delete libP[k]; rej(new Error('Gagal memuat ' + k + ' (cek internet)')); }; document.head.append(sc); })); }
async function needPdfJs() { await lib('pdfjs'); pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js'; }
async function needPdfLib() { await lib('pdflib'); }
async function needSvgPdf() { await lib('jspdf'); await lib('svg2pdf'); }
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
  await needPdfJs();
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
  busy('Menyiapkan pembaca PDF…'); await needPdfJs(); await needPdfLib();
  busy('Membaca PDF…');
  let pdf = await pdfjsLib.getDocument({ data: bytes.slice(0), isOffscreenCanvasSupported: false }).promise;
  const meta = await readMeta(pdf);
  if (meta && meta.pages && meta.pages.some(m => m.stamped)) { // render tanpa nomor lama (nomor digambar ulang otomatis)
    try { const d = await PDFLib.PDFDocument.load(bytes.slice(0), { ignoreEncryption: true, updateMetadata: false });
      d.getPages().forEach((pp, i) => { if (meta.pages[i] && meta.pages[i].stamped) pdfRemoveStamp(pp); });
      const clean = await d.save(); pdf.destroy(); pdf = await pdfjsLib.getDocument({ data: clean, isOffscreenCanvasSupported: false }).promise; } catch (e) { console.warn('bersihkan nomor', e); }
  }
  const proj = { id: uid(), name: fileName.replace(/\.pdf$/i, ''), fileName: /\.pdf$/i.test(fileName) ? fileName : fileName + '.pdf',
    pdfBlobId: await putBlob(new Blob([bytes], { type: 'application/pdf' })), pages: [], created: Date.now(), updated: Date.now(),
    apkUri: src.apkUri || null, gd: src.gd || null, dirty: false, stamp: meta ? meta.stamp !== false : true };
  for (let i = 1; i <= pdf.numPages; i++) {
    busy(`Membaca halaman ${i} dari ${pdf.numPages}…`);
    const page = await pdf.getPage(i); const r = await renderPdfPage(page);
    const m = meta && meta.pages && meta.pages[i - 1] || {};
    const pg = await newPage(proj, r.blob, m.name || `Halaman ${i}`, { pdfIndex: i - 1, ptW: r.ptW, ptH: r.ptH, note: m.note || '', target: m.target || 'Keduanya', done: !!m.done, marks: !!m.marks, pdfStamped: !!m.stamped });
    pg.versions[0].fromPdf = true; pg.versions[0].name = 'Dari PDF';
    if (m.edit && m.edit.kind === 'vector') { // halaman vektor yang dulu disimpan aplikasi ini
      try { const remap = {}; for (const [k, b] of Object.entries(m.edit.blobs || {})) remap[k] = await putBlob(b64ToBlob(b.d, b.t));
        const objs = JSON.parse(JSON.stringify(m.edit.edit.objects || [])); objs.forEach(o => { if (o.blobId) o.blobId = remap[o.blobId] || o.blobId; });
        const vv = await makeVectorVersion(objs, r.ptW, r.ptH, m.edit.vname || 'Vektor'); DB.del('blobs', pg.versions[0].blobId); pg.versions = [vv]; pg.active = 0; pg.vecGen = true;
      } catch (e) { console.warn('vektor gagal dibaca', e); }
    } else if (!m.edit && await isVectorPage(page)) {
      busy(`Halaman ${i} dari ${pdf.numPages}: membongkar vektor jadi objek…`);
      try { const vr = await pageToObjects(page); const vv = await makeVectorVersion(vr.objects, vr.w, vr.h, 'Vektor'); DB.del('blobs', pg.versions[0].blobId); pg.versions = [vv]; pg.active = 0; }
      catch (e) { console.warn('halaman tetap gambar', e); }
    } else if (m.edit) { // lapisan edit yang disimpan di dalam PDF
      try {
        const remap = {};
        for (const [k, b] of Object.entries(m.edit.blobs || {})) remap[k] = await putBlob(b64ToBlob(b.d, b.t));
        const edit = JSON.parse(JSON.stringify(m.edit.edit)); (edit.objects || []).forEach(o => { if (o.blobId) o.blobId = remap[o.blobId] || o.blobId; });
        pg.versions.push({ id: uid(), name: m.edit.vname || 'Bisa diedit', blobId: await putBlob(b64ToBlob(m.edit.base, m.edit.mime)), w: m.edit.w, h: m.edit.h, edit });
        pg.active = 1; await refreshThumb(pg);
      } catch (e) { console.warn('lapisan gagal dibaca', e); }
    }
    page.cleanup(); pg.savedSig = sigOf(pg); await savePage(pg); proj.pages.push(pg.id);
  }
  await saveProj(proj);
  if (src.handle) { try { await DB.put('handles', src.handle, proj.id); } catch (e) {} }
  pdf.destroy(); busy();
  return proj;
}

/* ---------------- susun PDF ---------------- */
async function buildPdf(proj, pages, q) {
  busy('Menyiapkan penyusun PDF…'); await needPdfLib();
  const { PDFDocument } = PDFLib;
  let src = null;
  if (proj.pdfBlobId) { try { const b = await getBlob(proj.pdfBlobId); if (b) src = await PDFDocument.load(await b.arrayBuffer(), { ignoreEncryption: true, updateMetadata: false }); } catch (e) { src = null; } }
  const out = await PDFDocument.create();
  const stamp = stampOn(proj), font = stamp ? await out.embedFont(PDFLib.StandardFonts.HelveticaBold) : null;
  const meta = { v: 1, app: 'ANZO Studio Revisi', stamp, pages: [] };
  const ref = pages.find(p => p.ptW); const refLong = ref ? Math.max(ref.ptW, ref.ptH) : null;
  const sizes = [], gen = [];
  // salin semua halaman yang tidak berubah dalam satu kali (font & logo yang dipakai bersama tidak digandakan)
  const keep = src ? pages.filter(pg => pg.pdfIndex != null && pg.pdfIndex < src.getPageCount() && !pageDirty(pg)).map(pg => pg.pdfIndex) : [];
  const uniq = [...new Set(keep)], copied = {}; if (uniq.length) (await out.copyPages(src, uniq)).forEach((cp, k) => { copied[uniq[k]] = cp; });
  for (let i = 0; i < pages.length; i++) {
    busy(`Menyusun halaman ${i + 1} dari ${pages.length}…`);
    const pg = pages[i], v = curV(pg);
    const m = { name: pg.name, note: pg.note, target: pg.target, done: pg.done, marks: pg.marks, stamped: stamp };
    if (src && pg.pdfIndex != null && pg.pdfIndex < src.getPageCount() && !pageDirty(pg)) {
      let cp = copied[pg.pdfIndex]; if (cp) delete copied[pg.pdfIndex]; else [cp] = await out.copyPages(src, [pg.pdfIndex]); out.addPage(cp);   // halaman tidak berubah: salin utuh (vektor tetap)
      if (pg.pdfStamped) pdfRemoveStamp(cp);
      if (stamp) { pdfFreshStream(cp); pdfDrawStamp(cp, i + 1, font); }
    } else if (v.kind === 'vector') {
      busy(`Menyusun halaman vektor ${i + 1} dari ${pages.length}…`);
      const vd = await PDFDocument.load(await vectorPageBytes(pg, v)); const [cp] = await out.copyPages(vd, [0]); out.addPage(cp);
      if (stamp) { pdfFreshStream(cp); pdfDrawStamp(cp, i + 1, font); }
      gen.push(pg.id);
    } else {
      const base = await getBlob(v.blobId);
      const jpg = !hasEdit(v.edit) && /jpe?g/.test(base.type) ? base : (hasEdit(v.edit) ? await flatten(v, 'image/jpeg', q) : await toJpeg(base, q));
      const img = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
      const long = pg.ptW ? Math.max(pg.ptW, pg.ptH) : (refLong || Math.max(v.w, v.h));
      const s = long / Math.max(v.w, v.h); const W = v.w * s, H = v.h * s;
      const p = out.addPage([W, H]); p.drawImage(img, { x: 0, y: 0, width: W, height: H });
      if (stamp) { pdfFreshStream(p); pdfDrawStamp(p, i + 1, font); }
    }
    if (v.kind === 'vector') { // objek vektor ikut disimpan supaya dibuka lagi persis sama
      if (pageDirty(pg) || pg.vecGen) { const blobs = {}; for (const id of blobIdsOfEdit(v.edit)) { let b = await getBlob(id); if (!b) continue; b = await shrinkLayer(b, q); blobs[id] = { t: b.type, d: await blobToB64(b) }; }
        m.edit = { kind: 'vector', vname: v.name, edit: { objects: (v.edit && v.edit.objects) || [] }, blobs }; }
    } else if (hasEdit(v.edit)) { // simpan lapisan supaya bisa diedit lagi di HP/PC lain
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
  return { bytes, sizes, gen };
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
  for (let i = 0; i < pages.length; i++) { const pg = pages[i]; pg.pdfIndex = i; pg.ptW = built.sizes[i].w; pg.ptH = built.sizes[i].h; pg.savedSig = sigOf(pg); pg.pdfStamped = stampOn(proj); if (built.gen.includes(pg.id)) pg.vecGen = true; await savePage(pg); }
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
    { label: '📤 Bagikan PDF (WhatsApp, dll)', sub: 'Kirim PDF terbaru, termasuk perubahan yang belum disimpan', fn: () => sharePdf(p) },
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
    { label: '📤 Bagikan gambar halaman (WhatsApp, dll)', fn: () => sharePageImage(pg) },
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
  await needPdfJs();
  const p = STATE.proj; busy('Membaca PDF…');
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isOffscreenCanvasSupported: false }).promise;
  for (let i = 1; i <= pdf.numPages; i++) { busy(`Menambah halaman ${i} dari ${pdf.numPages}…`); const page = await pdf.getPage(i); const r = await renderPdfPage(page); const pg = await newPage(p, r.blob, nextPageName(p), { ptW: r.ptW, ptH: r.ptH }); p.pages.push(pg.id); }
  pdf.destroy(); p.dirty = true; await saveProj(p); busy(); renderProject();
}
/* ---------- bagikan (WhatsApp, dll) ---------- */
async function shareBlob(blob, name, title) {
  if (BR && BR.share) { const tk = BR.temp(name); const r = await apkWrite(tk, blob); if (r !== 'ok') throw new Error(r); BR.share(tk, blob.type, '', title); return; }
  const file = new File([blob], name, { type: blob.type });
  if (!(navigator.canShare && navigator.canShare({ files: [file] }))) { downloadBlob(blob, name); toast('Browser ini tidak bisa langsung berbagi file. File diunduh, kirim lewat WhatsApp dari folder Download.', 6000); return; }
  // berbagi harus dari ketukan: tampilkan tombol setelah file siap
  await openSheet((c, close) => {
    c.innerHTML = `<h3>${esc(title)}</h3><p>${esc(name)} · ${fmtSize(blob.size)}</p><div class="acts"><button class="btn" data-x>Batal</button><button class="btn pri" data-ok>📤 Bagikan</button></div>`;
    c.querySelector('[data-x]').onclick = () => close();
    c.querySelector('[data-ok]').onclick = async () => { try { await navigator.share({ files: [file], title: name }); } catch (e) { if (e.name !== 'AbortError') toast('Gagal berbagi: ' + e.message); } close(); };
  });
}
async function sharePdf(proj) {
  if (!proj) return;
  if (ED.saveT) await saveEdit();
  try { const pages = await getPages(proj); const built = await buildPdf(proj, pages, quality()); busy();
    await shareBlob(new Blob([built.bytes], { type: 'application/pdf' }), proj.fileName || safeName(proj.name) + '.pdf', 'Bagikan PDF'); }
  catch (e) { busy(); toast('Gagal menyiapkan PDF: ' + e.message, 5000); }
}
async function shareCurrentPage() { if (!ED.pg) return; await saveEdit(); await sharePageImage(ED.pg); }
async function sharePageImage(pg) {
  try { busy('Menyiapkan gambar…'); const b = await pageImage(pg); busy(); const ext = /jpe?g/.test(b.type) ? 'jpg' : 'png';
    await shareBlob(b, `${safeName(STATE.proj.name)} - ${safeName(pg.name)}.${ext}`, 'Bagikan gambar halaman'); }
  catch (e) { busy(); toast('Gagal: ' + e.message, 5000); }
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
  if (ED.tmpBases && ED.tmpBases.size && pg) { const refs = new Set(); pg.versions.forEach(v => { refs.add(v.blobId); refs.add(v.origBlobId); }); ED.tmpBases.forEach(id => { if (!refs.has(id)) DB.del('blobs', id); }); ED.tmpBases.clear(); }
  PX.reset();
  ED.c.dispose(); ED.c = null; ED.pg = null; ED.draft = null; $('#props').innerHTML = '';
  if (ED.baseUrl) { URL.revokeObjectURL(ED.baseUrl); ED.baseUrl = null; }
  if (ED.thumbDirty && pg) { ED.thumbDirty = false; await refreshThumb(pg); }
}
function setEdTitle() { const ids = STATE.proj ? STATE.proj.pages : [], i = ids.indexOf(ED.pg.id); $('#edTitle').textContent = (i >= 0 ? `#${i + 1} · ` : '') + ED.pg.name; $('#edPrev').disabled = i <= 0; $('#edNext').disabled = i < 0 || i >= ids.length - 1; }
function navPage(d) { // pindah halaman langsung dari editor (tanpa kembali dulu); edit tersimpan otomatis
  if (!ED.pg || !STATE.proj) return; const ids = STATE.proj.pages, j = ids.indexOf(ED.pg.id) + d;
  if (j < 0 || j >= ids.length) { toast(d < 0 ? 'Ini halaman pertama' : 'Ini halaman terakhir'); return; }
  if (NAV_BUSY) return; NAV_BUSY = true;
  try { history.replaceState(null, '', '#e-' + ids[j]); } catch (e) {}
  busy('Memuat halaman…');
  openEditor(ids[j]).then(() => busy()).catch(e => { console.error(e); toast('Gagal pindah halaman: ' + e.message, 5000); }).finally(() => { NAV_BUSY = false; busy(); });
}
let NAV_BUSY = false;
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
  PX.reset(); ED.baseId = v.blobId;
  const e = v.edit || {}; ED.adj = { b: 0, c: 0, s: 0, h: 0, ...(e.adj || {}) }; ED.flipX = !!e.flipX; ED.flipY = !!e.flipY;
  ED.isVec = v.kind === 'vector'; c.perPixelTargetFind = false; c.targetFindTolerance = ED.isVec ? 4 : 10;
  ED.width = ED.isVec ? 1 : Math.max(2, Math.round(v.w / 200));
  if (ED.baseUrl) URL.revokeObjectURL(ED.baseUrl);
  ED.baseUrl = URL.createObjectURL(await getBlob(v.blobId));
  const img = await loadFImg(ED.baseUrl); ED.base = img; applyBase(img, { adj: ED.adj, flipX: ED.flipX, flipY: ED.flipY }); c.setBackgroundImage(img);
  await new Promise(r => requestAnimationFrame(r)); fitView();
  c.renderOnAddRemove = false;
  const pageArea = v.w * v.h;
  (await enliven(e.objects)).forEach(o => { c.add(o); lockApply(o); if (ED.isVec && o.width * o.height * Math.abs((o.scaleX || 1) * (o.scaleY || 1)) > pageArea * 0.12) o.perPixelTargetFind = true; });
  c.renderOnAddRemove = true; c.renderAll(); ED.loading = false;
  ED.undo = [JSON.stringify(stateOf())]; ED.redo = []; updUndo();
  bindCanvas(c); setTool('select');
}
function fitView() {
  const c = ED.c; if (!c) return; const st = $('#stage'); const W = st.clientWidth, H = st.clientHeight; if (!W || !H) return;
  c.setDimensions({ width: W, height: H }); const v = ED.v; const z = Math.min(W / v.w, H / v.h) * 0.92;
  c.setViewportTransform([z, 0, 0, z, (W - v.w * z) / 2, (H - v.h * z) / 2]); c.requestRenderAll();
}
function stateOf() { return { objects: ED.c.getObjects().filter(o => !o.isDraft).map(ser), adj: { ...ED.adj }, flipX: ED.flipX, flipY: ED.flipY, baseId: ED.baseId }; }
const editOnly = st => { const { baseId, ...r } = st; return r; };
function commit() {
  if (ED.loading || !ED.c) return;
  const s = JSON.stringify(stateOf()); if (s === ED.undo[ED.undo.length - 1]) return;
  ED.undo.push(s); if (ED.undo.length > 80) ED.undo.shift(); ED.redo = []; updUndo(); scheduleSave();
}
function scheduleSave() { clearTimeout(ED.saveT); ED.saveT = setTimeout(saveEdit, 500); }
async function saveEdit() {
  clearTimeout(ED.saveT); ED.saveT = null; if (!ED.pg || !ED.c) return;
  const st = stateOf(); ED.v.edit = hasEdit(st) ? editOnly(st) : null;
  if (ED.baseId && ED.baseId !== ED.v.blobId) { if (!ED.v.origBlobId) ED.v.origBlobId = ED.v.blobId; ED.v.blobId = ED.baseId; }
  renderVersionSelect();
  await savePage(ED.pg); ED.thumbDirty = true;
}
function updUndo() { $('#edUndo').disabled = ED.undo.length < 2; $('#edRedo').disabled = !ED.redo.length; }
async function restore(s) {
  const st = JSON.parse(s), c = ED.c; ED.loading = true;
  c.discardActiveObject(); c.getObjects().slice().forEach(o => c.remove(o));
  if (st.baseId && st.baseId !== ED.baseId) await PX.loadBase(st.baseId);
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
  c.on('after:render', () => PX.drawOverlay(c.contextContainer));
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
  if (PX.owns(t) || t === 'crange') { PX.down(e, p); return; }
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
  if ((PX.owns(ED.tool) || ED.tool === 'crange') && !ED.pinch && !ED.spacePan) { PX.move(e, c.getPointer(e)); return; }
  const d = ED.draft; if (!d || !d.obj || ED.pinch || d.done) return;
  let p = c.getPointer(e);
  if (d.t === 'line') { p = snapPt(d.x, d.y, p.x, p.y); d.obj.set({ x2: p.x, y2: p.y }); }
  else if (d.t === 'arrow') { p = snapPt(d.x, d.y, p.x, p.y); const n = new fabric.Path(arrowD(d.x, d.y, p.x, p.y, ED.width), { ...d.obj.toObject(['nm', 'arrow', 'isDraft']), path: undefined, left: undefined, top: undefined, width: undefined, height: undefined, pathOffset: undefined, isDraft: true, selectable: false, evented: false, objectCaching: false }); c.remove(d.obj); d.obj = n; c.add(n); d.end = p; }
  else if (d.t === 'ellipse') d.obj.set({ left: Math.min(d.x, p.x), top: Math.min(d.y, p.y), rx: Math.abs(p.x - d.x) / 2, ry: Math.abs(p.y - d.y) / 2 });
  else d.obj.set({ left: Math.min(d.x, p.x), top: Math.min(d.y, p.y), width: Math.abs(p.x - d.x), height: Math.abs(p.y - d.y) });
  d.obj.setCoords(); c.requestRenderAll();
}
function onUp(o) {
  if (ED.tool === 'pan' || ED.spacePan || ED.panLast) { ED.panLast = null; if (ED.spacePan) ED.c.setCursor('grab'); return; }
  if (PX.owns(ED.tool) || ED.tool === 'crange') { PX.up(o && o.e); return; }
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
  const c = ED.c, drawing = ['text', 'line', 'arrow', 'rect', 'ellipse', 'pick', 'crop', 'pan'].includes(t) || PX.owns(t) || t === 'crange';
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
  if (ED.isVec && (t === 'g-sel' || t === 'g-heal' || PX.owns(t) || t === 'crop' || t === 'adjust')) { vecOnlyRaster(); return; }
  if (t === 'g-sel' || t === 'g-heal' || t === 'g-adj') {
    let g = t === 'g-sel' ? PX.SEL : t === 'g-heal' ? PX.HEAL : PX.ADJ;
    if (ED.isVec && t === 'g-adj') g = { doccolors: PX.ADJ.doccolors };
    menu({ 'g-sel': 'Seleksi', 'g-heal': 'Perbaiki', 'g-adj': 'Warna' }[t], Object.entries(g).map(([k, [nm, ic, sc]]) => ({ label: `${ic}  ${nm}${sc ? '   (' + sc + ')' : ''}`, fn: () => setTool(k) })));
    return;
  }
  const prevTool = ED.tool;
  if (ED.draft && t !== ED.tool) cancelDraft();
  if (t === 'pick') ED.pickTargets = c.getActiveObjects();
  ED.tool = t; $$('#tools button').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  const drawing = toolFlags(t);
  if (t === 'brush') { const br = new fabric.PencilBrush(c); br.color = ED.color; br.width = ED.width; br.decimate = 2; c.freeDrawingBrush = br; }
  if (drawing || t === 'brush') c.discardActiveObject();
  [['g-sel', PX.SEL], ['g-heal', PX.HEAL], ['g-adj', PX.ADJ]].forEach(([g, set]) => { const b = $(`#tools [data-tool="${g}"]`); if (!b) return; const on = !!set[t]; b.classList.toggle('on', on); if (on) b.innerHTML = `<i>${set[t][1]}</i>${set[t][0].split(' ')[0]}`; });
  c.requestRenderAll(); renderProps(); PX.enter(t, prevTool);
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
  if (PX.owns(t) || t === 'crange') { P.innerHTML = PX.props(t); PX.afterProps(); return; }
  if (t === 'doccolors') { P.innerHTML = docColorsHTML(); return; }
  let h = '';
  if (t === 'adjust') {
    h = `<h4>Sesuaikan gambar dasar</h4>${rng('adj.b', 'Kecerahan', ED.adj.b, -100, 100)}${rng('adj.c', 'Kontras', ED.adj.c, -100, 100)}${rng('adj.s', 'Saturasi', ED.adj.s, -100, 100)}${rng('adj.h', 'Rona warna', ED.adj.h, -180, 180)}
    <div class="row"><button class="btn" data-a="flipX">⇋ Balik kiri-kanan</button><button class="btn" data-a="flipY">⇵ Balik atas-bawah</button><button class="btn" data-a="rot">↻ Putar 90°</button><button class="btn" data-a="adjReset">Reset</button></div>
    <p class="hint">Putar 90° membuat versi baru; versi lama tetap ada di pilihan versi.</p>`;
  } else if (t === 'crop') {
    h = ED.draft && ED.draft.done ? `<h4>Crop</h4><div class="row"><button class="btn pri" data-a="cropApply">Terapkan crop</button><button class="btn" data-a="cropCancel">Batal</button></div><p class="hint">Hasil crop jadi versi baru. Tarik lagi untuk mengulang kotak.</p>`
      : `<h4>Crop</h4><p class="hint">Tarik kotak di atas gambar untuk memilih area yang dipertahankan.</p>`;
  } else if (t === 'layers') {
    const objs = ED.c.getObjects().filter(o => !o.isDraft && !o.ghost).slice().reverse();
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
      h += `<textarea data-p="text" rows="2">${esc(o.text)}</textarea><div class="row"><span class="lbl">Huruf</span><select data-p="fontFamily">${VFONTS.map(([v, l]) => `<option value="${esc(v)}" ${v === o.fontFamily ? 'selected' : ''}>${l}</option>`).join('')}${FONTS.map(f => `<option value="${esc(f)}" ${f === o.fontFamily ? 'selected' : ''}>${f}</option>`).join('')}${[...VFONTS.map(x => x[0]), ...FONTS].includes(o.fontFamily) ? '' : `<option value="${esc(o.fontFamily)}" selected>${esc(String(o.fontFamily).split(',')[0].replace(/['"]/g, ''))}</option>`}</select></div>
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
    if (ED.isVec) h += vecPanel(sel);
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
  if (e.target.dataset.pxr || e.target.dataset.pxc) { PX.input(e); return; }
  if (vecInput(e)) return;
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
  const c = ED.c; if (!c) return;
  if (await PX.click(e)) return;
  if (vecClick(e)) return; const objs = c.getActiveObjects(), o = objs[0];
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
  if (ED.isVec) { vecOnlyRaster(); return; }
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
    ED.pg.versions.push({ id: uid(), name: `${base} ${n}`, blobId: await putBlob(out), w: cv.width, h: cv.height, edit: hasEdit(st) ? editOnly(st) : null });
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
async function copyImageToClipboard() { if (ED.saveT) { clearTimeout(ED.saveT); ED.saveT = null; const st = stateOf(); ED.v.edit = hasEdit(st) ? editOnly(st) : null; if (ED.baseId && ED.baseId !== ED.v.blobId) { if (!ED.v.origBlobId) ED.v.origBlobId = ED.v.blobId; ED.v.blobId = ED.baseId; } savePage(ED.pg); ED.thumbDirty = true; } copyVersionImage(ED.v, ED.pg.name, ED.pg); }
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
    v.origBlobId && { label: 'Kembalikan piksel asli versi ini', sub: 'Membatalkan semua edit piksel (seleksi, perbaikan, warna)', fn: async () => { ED.baseId = v.origBlobId; await PX.loadBase(v.origBlobId); applyBase(ED.base, ED); ED.c.requestRenderAll(); commit(); toast('Piksel asli dikembalikan'); } },
    ED.isVec && { label: 'Jadikan versi gambar (raster)', sub: 'Untuk memakai alat Seleksi, Perbaiki, Hue/Levels. Versi vektor tetap ada.', fn: rasterizeVersion },
    { label: '📤 Bagikan gambar halaman ini (WhatsApp, dll)', fn: shareCurrentPage },
    { label: 'Simpan gambar halaman ini', fn: async () => { await saveEdit(); exportPageImage(pg); } },
    { label: 'Tempel gambar dari clipboard', fn: () => pasteButton(pastedInEditor) },
    { label: 'Simpan PDF projek', sub: 'Menimpa file PDF', fn: async () => { await saveEdit(); saveProject(STATE.proj); } }
  ]);
}

/* =========================================================
   PIKSEL ala Photoshop: seleksi, perbaikan, Hue/Saturation, Levels, Color Range
   Semua bekerja pada piksel gambar dasar versi aktif (PNG tanpa kompresi).
   ========================================================= */
const PX = (() => {
  const SEL = { objsel: ['Pilih Objek', '⬚', 'W'], quicksel: ['Seleksi Cepat', '🖌', 'W'], wand: ['Tongkat Ajaib', '🪄', 'W'], selbrush: ['Kuas Seleksi', '◍', 'L'], lasso: ['Laso', '➰', 'L'], polylasso: ['Laso Poligon', '⬠', 'L'], maglasso: ['Laso Magnet', '🧲', 'L'], crange: ['Rentang Warna', '🎯', ''] };
  const HEAL = { spotheal: ['Spot Healing', '🩹', 'J'], remove: ['Hapus (Remove)', '🧽', 'J'], healbrush: ['Healing Brush', '✚', 'J'], patch: ['Patch', '▦', 'J'] };
  const ADJ = { doccolors: ['Warna Dokumen', '🎨', ''], huesat: ['Hue/Saturasi', '🌈', 'Ctrl+U'], levels: ['Levels', '📊', 'Ctrl+L'], adjust: ['Kecerahan & Balik', '☀', ''] };
  const BRUSH = ['quicksel', 'selbrush', 'spotheal', 'remove', 'healbrush'];
  const O = { mode: 'new', tol: 32, contig: true, brush: 40, healSrc: null, setSrc: false, fuzz: 60, cr: [], crMinus: [], crInv: false, crPick: 'add' };
  let sel = null, selCanvas = null, ST = null, poly = null, grad = null, patchOff = null, cursor = null;
  const W = () => ED.v.w, H = () => ED.v.h;
  const owns = t => !!(SEL[t] || HEAL[t] || t === 'huesat' || t === 'levels');
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const tick = () => new Promise(r => setTimeout(r, 30));

  /* ---------- piksel ---------- */
  async function pix() {
    if (ED.pix && ED.pix.id === ED.baseId) return ED.pix;
    const el = ED.base._originalElement || ED.base.getElement();
    const c = document.createElement('canvas'); c.width = W(); c.height = H();
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(el, 0, 0);
    ED.pix = { id: ED.baseId, d: x.getImageData(0, 0, W(), H()) }; grad = null; return ED.pix;
  }
  function show(imgData) {
    const c = document.createElement('canvas'); c.width = imgData.width; c.height = imgData.height; c.getContext('2d').putImageData(imgData, 0, 0);
    ED.base.setElement(c); applyBase(ED.base, { adj: ED.adj, flipX: ED.flipX, flipY: ED.flipY }); ED.c.requestRenderAll();
  }
  async function flat() { // gabungkan flip ke piksel dulu supaya koordinat seleksi = koordinat piksel
    const P = await pix(); if (!ED.flipX && !ED.flipY) return P;
    const w = W(), h = H(), s = P.d.data, o = new Uint8ClampedArray(s.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const sx = ED.flipX ? w - 1 - x : x, sy = ED.flipY ? h - 1 - y : y; const a = (y * w + x) * 4, b = (sy * w + sx) * 4; o[a] = s[b]; o[a + 1] = s[b + 1]; o[a + 2] = s[b + 2]; o[a + 3] = s[b + 3]; }
    P.d.data.set(o); ED.flipX = ED.flipY = false; show(P.d); await commitPix(); return P;
  }
  async function commitPix() {
    const P = ED.pix; const c = document.createElement('canvas'); c.width = P.d.width; c.height = P.d.height; c.getContext('2d').putImageData(P.d, 0, 0);
    const id = await putBlob(await canvasToBlob(c, 'image/png'));
    (ED.tmpBases = ED.tmpBases || new Set()).add(id); ED.baseId = id; P.id = id; grad = null; commit();
  }
  async function loadBase(id) {
    const b = await getBlob(id); if (!b) return; const url = URL.createObjectURL(b);
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    ED.base.setElement(im); ED.baseId = id; ED.pix = null; grad = null;
  }

  /* ---------- seleksi ---------- */
  const hasSel = () => !!sel;
  function setSel(m, mode) {
    mode = mode || 'new';
    if (!m) sel = null;
    else if (mode === 'add' && sel) for (let i = 0; i < sel.length; i++) sel[i] = Math.max(sel[i], m[i]);
    else if (mode === 'sub') { if (!sel) return; for (let i = 0; i < sel.length; i++) sel[i] = Math.min(sel[i], 255 - m[i]); }
    else if (mode === 'int' && sel) for (let i = 0; i < sel.length; i++) sel[i] = Math.min(sel[i], m[i]);
    else sel = m;
    if (sel) { let any = false; for (let i = 0; i < sel.length; i++) if (sel[i] > 127) { any = true; break; } if (!any) sel = null; }
    buildSelCanvas(); ED.c && ED.c.requestRenderAll(); renderProps();
  }
  function buildSelCanvas() {
    if (!sel) { selCanvas = null; return; }
    const w = W(), h = H(), c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data;
    const inside = (xx, yy) => xx >= 0 && yy >= 0 && xx < w && yy < h && sel[yy * w + xx] > 127;
    const t = Math.max(1, Math.round(1.5 / Math.max(0.05, ED.c ? ED.c.getZoom() : 1)));
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
      const i = y * w + xx, k = i * 4;
      if (sel[i] > 127) {
        let edge = false;
        for (let r = 1; r <= t && !edge; r++) if (!inside(xx - r, y) || !inside(xx + r, y) || !inside(xx, y - r) || !inside(xx, y + r)) edge = true;
        if (edge) { const on = ((xx + y) >> 3) & 1; d[k] = d[k + 1] = d[k + 2] = on ? 0 : 255; d[k + 3] = 255; }
        else { d[k] = 243; d[k + 1] = 146; d[k + 2] = 0; d[k + 3] = 20; }
      }
    }
    x.putImageData(im, 0, 0); selCanvas = c;
  }
  function drawOverlay(ctx) {
    if (!selCanvas) return; const c = ED.c, r = c.getRetinaScaling(), v = c.viewportTransform;
    ctx.save(); ctx.setTransform(v[0] * r, v[1] * r, v[2] * r, v[3] * r, v[4] * r, v[5] * r); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(selCanvas, 0, 0); if (patchOff) { ctx.globalAlpha = 0.8; ctx.drawImage(selCanvas, patchOff.x, patchOff.y); } ctx.restore();
  }
  const newMask = () => new Uint8Array(W() * H());
  function selAll() { const m = newMask(); m.fill(255); setSel(m); }
  function invert() { if (!sel) return selAll(); const m = new Uint8Array(sel.length); for (let i = 0; i < m.length; i++) m[i] = 255 - sel[i]; setSel(m); }
  function boxBlur(m, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), src = Float32Array.from(m), n = 2 * r + 1;
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * w + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { tmp[y * w + x] = s / n; s += src[y * w + clamp(x + r + 1, 0, w - 1)] - src[y * w + clamp(x - r, 0, w - 1)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = s / n; s += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x]; } }
    return out;
  }
  function feather(r) { if (!sel || r < 1) return; let f = Float32Array.from(sel); for (let k = 0; k < 2; k++) f = boxBlur(f, W(), H(), Math.max(1, Math.round(r / 2))); const m = new Uint8Array(sel.length); for (let i = 0; i < m.length; i++) m[i] = clamp(Math.round(f[i]), 0, 255); setSel(m); }
  function grow(r) { if (!sel || !r) return; const f = boxBlur(sel, W(), H(), Math.abs(r)); const m = new Uint8Array(sel.length);
    for (let i = 0; i < m.length; i++) m[i] = r > 0 ? (f[i] > 1 ? 255 : 0) : (f[i] >= 254 ? 255 : 0); setSel(m); }

  function wandMask(P, x0, y0, tol, contig) {
    const w = W(), h = H(), d = P.d.data, m = newMask(); x0 = clamp(Math.round(x0), 0, w - 1); y0 = clamp(Math.round(y0), 0, h - 1);
    const i0 = (y0 * w + x0) * 4, r0 = d[i0], g0 = d[i0 + 1], b0 = d[i0 + 2];
    const ok = p => { const k = p * 4; return Math.abs(d[k] - r0) <= tol && Math.abs(d[k + 1] - g0) <= tol && Math.abs(d[k + 2] - b0) <= tol; };
    if (!contig) { for (let p = 0; p < w * h; p++) if (ok(p)) m[p] = 255; return m; }
    const stack = [y0 * w + x0]; m[stack[0]] = 255;
    while (stack.length) { const p = stack.pop(), x = p % w, y = (p / w) | 0;
      if (x > 0 && !m[p - 1] && ok(p - 1)) { m[p - 1] = 255; stack.push(p - 1); }
      if (x < w - 1 && !m[p + 1] && ok(p + 1)) { m[p + 1] = 255; stack.push(p + 1); }
      if (y > 0 && !m[p - w] && ok(p - w)) { m[p - w] = 255; stack.push(p - w); }
      if (y < h - 1 && !m[p + w] && ok(p + w)) { m[p + w] = 255; stack.push(p + w); } }
    return m;
  }
  function quickMask(P, pts, rad, tol) {
    const w = W(), h = H(), d = P.d.data, m = newMask(), win = rad * 5;
    const seeds = [];
    pts.forEach(q => { let r = 0, g = 0, b = 0, n = 0;
      for (let y = -rad; y <= rad; y += 2) for (let x = -rad; x <= rad; x += 2) { if (x * x + y * y > rad * rad) continue; const xx = clamp(Math.round(q.x + x), 0, w - 1), yy = clamp(Math.round(q.y + y), 0, h - 1), k = (yy * w + xx) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; n++; }
      seeds.push([r / n, g / n, b / n]); });
    const near = k => { for (const s of seeds) if (Math.abs(d[k] - s[0]) <= tol && Math.abs(d[k + 1] - s[1]) <= tol && Math.abs(d[k + 2] - s[2]) <= tol) return true; return false; };
    pts.forEach(q => {
      const x0 = clamp(Math.round(q.x - win), 0, w - 1), x1 = clamp(Math.round(q.x + win), 0, w - 1), y0 = clamp(Math.round(q.y - win), 0, h - 1), y1 = clamp(Math.round(q.y + win), 0, h - 1);
      const st = []; for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) { if (x * x + y * y > rad * rad) continue; const xx = Math.round(q.x + x), yy = Math.round(q.y + y); if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const p = yy * w + xx; if (!m[p]) { m[p] = 255; st.push(p); } }
      while (st.length) { const p = st.pop(), x = p % w, y = (p / w) | 0;
        for (const n of [x > x0 ? p - 1 : -1, x < x1 ? p + 1 : -1, y > y0 ? p - w : -1, y < y1 ? p + w : -1]) if (n >= 0 && !m[n] && near(n * 4)) { m[n] = 255; st.push(n); } }
    });
    return m;
  }
  function objMask(P, r) {
    const w = W(), h = H(), d = P.d.data;
    const x0 = clamp(Math.round(Math.min(r.x0, r.x1)), 0, w - 1), x1 = clamp(Math.round(Math.max(r.x0, r.x1)), 0, w - 1), y0 = clamp(Math.round(Math.min(r.y0, r.y1)), 0, h - 1), y1 = clamp(Math.round(Math.max(r.y0, r.y1)), 0, h - 1);
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1; if (bw < 4 || bh < 4) return null;
    // warna latar dari tepi kotak → beberapa pusat warna
    const samp = []; const step = Math.max(1, Math.round((bw + bh) / 300));
    for (let x = x0; x <= x1; x += step) { samp.push((y0 * w + x) * 4, (y1 * w + x) * 4); }
    for (let y = y0; y <= y1; y += step) { samp.push((y * w + x0) * 4, (y * w + x1) * 4); }
    let cen = []; for (let i = 0; i < 8; i++) { const k = samp[Math.floor(i * samp.length / 8)]; cen.push([d[k], d[k + 1], d[k + 2]]); }
    for (let it = 0; it < 6; it++) { const acc = cen.map(() => [0, 0, 0, 0]);
      for (const k of samp) { let bi = 0, bd = 1e9; cen.forEach((c, i) => { const e = (d[k] - c[0]) ** 2 + (d[k + 1] - c[1]) ** 2 + (d[k + 2] - c[2]) ** 2; if (e < bd) { bd = e; bi = i; } }); const a = acc[bi]; a[0] += d[k]; a[1] += d[k + 1]; a[2] += d[k + 2]; a[3]++; }
      cen = cen.map((c, i) => acc[i][3] ? [acc[i][0] / acc[i][3], acc[i][1] / acc[i][3], acc[i][2] / acc[i][3]] : c); }
    const T = 40 * 40 * 1.0, fg = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const k = ((y + y0) * w + x + x0) * 4; let bd = 1e9; for (const c of cen) { const e = (d[k] - c[0]) ** 2 + (d[k + 1] - c[1]) ** 2 + (d[k + 2] - c[2]) ** 2; if (e < bd) bd = e; } fg[y * bw + x] = bd > T ? 1 : 0; }
    // komponen terbesar
    const lab = new Int32Array(bw * bh); let best = 0, bestN = 0, cur = 0;
    for (let p = 0; p < bw * bh; p++) { if (!fg[p] || lab[p]) continue; cur++; let n = 0; const st = [p]; lab[p] = cur;
      while (st.length) { const q = st.pop(); n++; const x = q % bw, y = (q / bw) | 0; for (const t of [x > 0 ? q - 1 : -1, x < bw - 1 ? q + 1 : -1, y > 0 ? q - bw : -1, y < bh - 1 ? q + bw : -1]) if (t >= 0 && fg[t] && !lab[t]) { lab[t] = cur; st.push(t); } }
      if (n > bestN) { bestN = n; best = cur; } }
    if (!best) return null;
    // isi lubang: yang tidak terjangkau dari tepi = objek
    const out = new Uint8Array(bw * bh), bg = new Uint8Array(bw * bh), st = [];
    for (let p = 0; p < bw * bh; p++) { const x = p % bw, y = (p / bw) | 0; if ((x === 0 || y === 0 || x === bw - 1 || y === bh - 1) && lab[p] !== best) { bg[p] = 1; st.push(p); } }
    while (st.length) { const q = st.pop(), x = q % bw, y = (q / bw) | 0; for (const t of [x > 0 ? q - 1 : -1, x < bw - 1 ? q + 1 : -1, y > 0 ? q - bw : -1, y < bh - 1 ? q + bw : -1]) if (t >= 0 && !bg[t] && lab[t] !== best) { bg[t] = 1; st.push(t); } }
    const m = newMask(); for (let p = 0; p < bw * bh; p++) if (!bg[p]) m[((p / bw | 0) + y0) * w + (p % bw) + x0] = 255;
    return m;
  }
  function polyMask(pts) {
    const c = document.createElement('canvas'); c.width = W(); c.height = H(); const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y)); x.closePath(); x.fill();
    const d = x.getImageData(0, 0, W(), H()).data, m = newMask(); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3]; return m;
  }
  function strokeMask(pts, rad) {
    const c = document.createElement('canvas'); c.width = W(); c.height = H(); const x = c.getContext('2d', { willReadFrequently: true });
    x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = rad * 2; x.lineCap = x.lineJoin = 'round'; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y));
    if (pts.length === 1) { x.arc(pts[0].x, pts[0].y, rad, 0, Math.PI * 2); x.fill(); } else x.stroke();
    const d = x.getImageData(0, 0, W(), H()).data, m = newMask(); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 0 ? 255 : 0; return m;
  }
  async function gradMap() {
    if (grad && grad.id === ED.baseId) return grad.g; const P = await pix(); const w = W(), h = H(), d = P.d.data, gr = new Float32Array(w * h), g = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) gr[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const gx = gr[i + 1] - gr[i - 1] + 0.5 * (gr[i - w + 1] - gr[i - w - 1] + gr[i + w + 1] - gr[i + w - 1]); const gy = gr[i + w] - gr[i - w] + 0.5 * (gr[i + w - 1] - gr[i - w - 1] + gr[i + w + 1] - gr[i - w + 1]); g[i] = gx * gx + gy * gy; }
    grad = { id: ED.baseId, g }; return g;
  }
  function snap(g, p, r) { const w = W(), h = H(); let bx = p.x, by = p.y, bv = -1; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const xx = Math.round(p.x + x), yy = Math.round(p.y + y); if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= h - 1) continue; const v = g[yy * w + xx] / (1 + 0.02 * (x * x + y * y)); if (v > bv) { bv = v; bx = xx; by = yy; } } return { x: bx, y: by }; }

  /* ---------- isi harmonik (dipakai healing & inpaint) ---------- */
  function harmonic(w, h, known, vals) { // isi nilai di piksel tak dikenal (3 kanal) secara halus
    if (w * h <= 48 * 48 || w < 4 || h < 4) {
      for (let i = 0; i < w * h; i++) if (!known[i]) vals[i * 3] = vals[i * 3 + 1] = vals[i * 3 + 2] = 0;
      for (let it = 0; it < Math.max(w, h) * 3; it++) jacobi(w, h, known, vals);
      return;
    }
    const w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2), k2 = new Uint8Array(w2 * h2), v2 = new Float32Array(w2 * h2 * 3), n2 = new Float32Array(w2 * h2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!known[i]) continue; const j = (y >> 1) * w2 + (x >> 1); k2[j] = 1; n2[j]++; v2[j * 3] += vals[i * 3]; v2[j * 3 + 1] += vals[i * 3 + 1]; v2[j * 3 + 2] += vals[i * 3 + 2]; }
    for (let j = 0; j < w2 * h2; j++) if (n2[j]) { v2[j * 3] /= n2[j]; v2[j * 3 + 1] /= n2[j]; v2[j * 3 + 2] /= n2[j]; }
    harmonic(w2, h2, k2, v2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (known[i]) continue; const j = (y >> 1) * w2 + (x >> 1); vals[i * 3] = v2[j * 3]; vals[i * 3 + 1] = v2[j * 3 + 1]; vals[i * 3 + 2] = v2[j * 3 + 2]; }
    for (let it = 0; it < 30; it++) jacobi(w, h, known, vals);
  }
  function jacobi(w, h, known, v) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (known[i]) continue; let r = 0, g = 0, b = 0, n = 0;
      if (x > 0) { r += v[(i - 1) * 3]; g += v[(i - 1) * 3 + 1]; b += v[(i - 1) * 3 + 2]; n++; }
      if (x < w - 1) { r += v[(i + 1) * 3]; g += v[(i + 1) * 3 + 1]; b += v[(i + 1) * 3 + 2]; n++; }
      if (y > 0) { r += v[(i - w) * 3]; g += v[(i - w) * 3 + 1]; b += v[(i - w) * 3 + 2]; n++; }
      if (y < h - 1) { r += v[(i + w) * 3]; g += v[(i + w) * 3 + 1]; b += v[(i + w) * 3 + 2]; n++; }
      if (n) { v[i * 3] = r / n; v[i * 3 + 1] = g / n; v[i * 3 + 2] = b / n; } }
  }
  function bbox(m, w, h, thr = 127) { let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] > thr) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : { x0, y0, x1, y1 }; }

  /** healing: isi area mask dengan tekstur sumber (offset dx,dy) yang warnanya disesuaikan ke sekitarnya */
  function healBlend(d, src, mask, dx, dy) {
    const w = W(), h = H(), b = bbox(mask, w, h, 0); if (!b) return;
    const X0 = clamp(b.x0 - 2, 0, w - 1), Y0 = clamp(b.y0 - 2, 0, h - 1), X1 = clamp(b.x1 + 2, 0, w - 1), Y1 = clamp(b.y1 + 2, 0, h - 1), bw = X1 - X0 + 1, bh = Y1 - Y0 + 1;
    const known = new Uint8Array(bw * bh), D = new Float32Array(bw * bh * 3), S = new Float32Array(bw * bh * 3);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const gx = x + X0, gy = y + Y0, i = y * bw + x, k = (gy * w + gx) * 4, sk = (clamp(gy + dy, 0, h - 1) * w + clamp(gx + dx, 0, w - 1)) * 4;
      S[i * 3] = src[sk]; S[i * 3 + 1] = src[sk + 1]; S[i * 3 + 2] = src[sk + 2];
      if (!mask[gy * w + gx]) { known[i] = 1; D[i * 3] = src[k] - src[sk]; D[i * 3 + 1] = src[k + 1] - src[sk + 1]; D[i * 3 + 2] = src[k + 2] - src[sk + 2]; }
    }
    harmonic(bw, bh, known, D);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const gi = (y + Y0) * w + x + X0, a = mask[gi] / 255; if (!a) continue; const i = y * bw + x, k = gi * 4;
      for (let c = 0; c < 3; c++) d[k + c] = clamp(Math.round(src[k + c] * (1 - a) + (S[i * 3 + c] + D[i * 3 + c]) * a), 0, 255); }
  }

  /** content-aware fill (PatchMatch sederhana, multi-skala) */
  function inpaint(d, hole, pr = 2) {
    const w = W(), h = H(), b = bbox(hole, w, h, 0); if (!b) return;
    const bwH = b.x1 - b.x0 + 1, bhH = b.y1 - b.y0 + 1, mg = clamp(Math.max(bwH, bhH), 24, 180);
    const X0 = clamp(b.x0 - mg, 0, w - 1), Y0 = clamp(b.y0 - mg, 0, h - 1), X1 = clamp(b.x1 + mg, 0, w - 1), Y1 = clamp(b.y1 + mg, 0, h - 1);
    let L = { w: X1 - X0 + 1, h: Y1 - Y0 + 1 }; L.img = new Float32Array(L.w * L.h * 3); L.hole = new Uint8Array(L.w * L.h);
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const i = y * L.w + x, k = ((y + Y0) * w + x + X0) * 4; L.img[i * 3] = d[k]; L.img[i * 3 + 1] = d[k + 1]; L.img[i * 3 + 2] = d[k + 2]; L.hole[i] = hole[(y + Y0) * w + x + X0] ? 1 : 0; }
    const levels = [L];
    while (true) { const t = levels[levels.length - 1]; const hb = bbox(t.hole, t.w, t.h, 0); if (!hb || Math.max(hb.x1 - hb.x0, hb.y1 - hb.y0) < 8 || Math.min(t.w, t.h) < 24) break;
      const n = { w: Math.ceil(t.w / 2), h: Math.ceil(t.h / 2) }; n.img = new Float32Array(n.w * n.h * 3); n.hole = new Uint8Array(n.w * n.h); const cnt = new Float32Array(n.w * n.h);
      for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const i = y * t.w + x, j = (y >> 1) * n.w + (x >> 1); if (t.hole[i]) { n.hole[j] = 1; continue; } cnt[j]++; n.img[j * 3] += t.img[i * 3]; n.img[j * 3 + 1] += t.img[i * 3 + 1]; n.img[j * 3 + 2] += t.img[i * 3 + 2]; }
      for (let j = 0; j < n.w * n.h; j++) if (cnt[j]) { n.img[j * 3] /= cnt[j]; n.img[j * 3 + 1] /= cnt[j]; n.img[j * 3 + 2] /= cnt[j]; }
      levels.push(n); }
    // tingkat paling kasar: isi halus
    { const c = levels[levels.length - 1], known = new Uint8Array(c.w * c.h); for (let i = 0; i < known.length; i++) known[i] = c.hole[i] ? 0 : 1; harmonic(c.w, c.h, known, c.img); }
    let prevNNF = null;
    for (let li = levels.length - 1; li >= 0; li--) {
      const t = levels[li], tw = t.w, th = t.h, img = t.img, hl = t.hole, r = li === 0 ? pr : 2;
      if (li < levels.length - 1) { const c = levels[li + 1]; for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const i = y * tw + x; if (!hl[i]) continue; const j = (y >> 1) * c.w + (x >> 1); img[i * 3] = c.img[j * 3]; img[i * 3 + 1] = c.img[j * 3 + 1]; img[i * 3 + 2] = c.img[j * 3 + 2]; } }
      // sumber valid: patch penuh di luar lubang
      const valid = new Uint8Array(tw * th), list = [];
      for (let y = r; y < th - r; y++) for (let x = r; x < tw - r; x++) { let ok = 1; for (let yy = -r; yy <= r && ok; yy++) for (let xx = -r; xx <= r; xx++) if (hl[(y + yy) * tw + x + xx]) { ok = 0; break; } if (ok) { valid[y * tw + x] = 1; list.push(y * tw + x); } }
      if (!list.length) { prevNNF = null; continue; }
      const holes = []; for (let i = 0; i < tw * th; i++) if (hl[i]) holes.push(i);
      const nnf = new Int32Array(tw * th).fill(-1);
      for (const i of holes) { let s = -1; if (prevNNF) { const x = i % tw, y = (i / tw) | 0, pw = levels[li + 1].w, ps = prevNNF[(y >> 1) * pw + (x >> 1)]; if (ps >= 0) { const sx = clamp((ps % pw) * 2 + (x & 1), 0, tw - 1), sy = clamp(((ps / pw) | 0) * 2 + (y & 1), 0, th - 1); if (valid[sy * tw + sx]) s = sy * tw + sx; } } nnf[i] = s >= 0 ? s : list[(Math.random() * list.length) | 0]; }
      const dist = (p, s, best) => { const px = p % tw, py = (p / tw) | 0, sx = s % tw, sy = (s / tw) | 0; let e = 0;
        for (let yy = -r; yy <= r; yy++) { const ty = py + yy; if (ty < 0 || ty >= th) continue; for (let xx = -r; xx <= r; xx++) { const tx = px + xx; if (tx < 0 || tx >= tw) continue; const a = (ty * tw + tx) * 3, c = ((sy + yy) * tw + sx + xx) * 3; const dr = img[a] - img[c], dg = img[a + 1] - img[c + 1], db = img[a + 2] - img[c + 2]; e += dr * dr + dg * dg + db * db; } if (e > best) return e; }
        return e; };
      const iters = li === 0 ? 3 : 5, cost = new Float32Array(tw * th);
      for (let it = 0; it < iters; it++) {
        for (const i of holes) cost[i] = dist(i, nnf[i], 1e30);
        const order = it % 2 ? holes.slice().reverse() : holes, dir = it % 2 ? -1 : 1;
        for (const p of order) {
          const px = p % tw, py = (p / tw) | 0;
          for (const q of [px - dir >= 0 && px - dir < tw ? p - dir : -1, py - dir >= 0 && py - dir < th ? p - dir * tw : -1]) {
            if (q < 0 || !hl[q] || nnf[q] < 0) continue; const s = nnf[q] + (p - q); const sx = s % tw; if (s < 0 || s >= tw * th || Math.abs(sx - (nnf[q] % tw)) > 1 || !valid[s]) continue;
            const e = dist(p, s, cost[p]); if (e < cost[p]) { cost[p] = e; nnf[p] = s; } }
          let R = Math.max(tw, th); const bx = nnf[p] % tw, by = (nnf[p] / tw) | 0;
          while (R >= 1) { const sx = clamp(bx + Math.round((Math.random() * 2 - 1) * R), r, tw - 1 - r), sy = clamp(by + Math.round((Math.random() * 2 - 1) * R), r, th - 1 - r), s = sy * tw + sx;
            if (valid[s]) { const e = dist(p, s, cost[p]); if (e < cost[p]) { cost[p] = e; nnf[p] = s; } } R >>= 1; }
        }
        // voting
        const acc = new Float32Array(tw * th * 3), wt = new Float32Array(tw * th);
        for (const p of holes) { const px = p % tw, py = (p / tw) | 0, s = nnf[p], sx = s % tw, sy = (s / tw) | 0, wgt = 1 / (1 + cost[p] / (2 * r + 1) ** 2 / 400);
          for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) { const tx = px + xx, ty = py + yy; if (tx < 0 || ty < 0 || tx >= tw || ty >= th) continue; const q = ty * tw + tx; if (!hl[q]) continue; const c = ((sy + yy) * tw + sx + xx) * 3; acc[q * 3] += img[c] * wgt; acc[q * 3 + 1] += img[c + 1] * wgt; acc[q * 3 + 2] += img[c + 2] * wgt; wt[q] += wgt; } }
        for (const q of holes) if (wt[q]) { img[q * 3] = acc[q * 3] / wt[q]; img[q * 3 + 1] = acc[q * 3 + 1] / wt[q]; img[q * 3 + 2] = acc[q * 3 + 2] / wt[q]; }
      }
      prevNNF = nnf;
    }
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const i = y * L.w + x; if (!L.hole[i]) continue; const k = ((y + Y0) * w + x + X0) * 4; d[k] = clamp(Math.round(L.img[i * 3]), 0, 255); d[k + 1] = clamp(Math.round(L.img[i * 3 + 1]), 0, 255); d[k + 2] = clamp(Math.round(L.img[i * 3 + 2]), 0, 255); }
  }

  /* ---------- aksi seleksi ---------- */
  async function contentFill(mask) {
    mask = mask || sel; if (!mask) { toast('Buat seleksi dulu'); return; }
    busy('Mengisi otomatis (content-aware)…'); await tick();
    try { const P = await flat(); const hole = new Uint8Array(mask.length); for (let i = 0; i < hole.length; i++) hole[i] = mask[i] > 20 ? 1 : 0;
      const g = boxBlur(hole.map(v => v * 255), W(), H(), 2); for (let i = 0; i < hole.length; i++) hole[i] = g[i] > 0 ? 1 : 0;
      inpaint(P.d.data, hole, 3); show(P.d); await commitPix(); } catch (e) { console.error(e); toast('Gagal: ' + e.message); }
    busy();
  }
  async function fillColor() {
    if (!sel) { toast('Buat seleksi dulu'); return; } const P = await flat(), d = P.d.data, c = ED.color, r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
    for (let i = 0; i < sel.length; i++) { const a = sel[i] / 255; if (!a) continue; const k = i * 4; d[k] = d[k] * (1 - a) + r * a; d[k + 1] = d[k + 1] * (1 - a) + g * a; d[k + 2] = d[k + 2] * (1 - a) + b * a; }
    show(P.d); await commitPix();
  }
  async function toLayer(cut) {
    if (!sel) { toast('Buat seleksi dulu'); return; } const P = await flat(), w = W(), b = bbox(sel, w, H(), 0); if (!b) return;
    const cw = b.x1 - b.x0 + 1, ch = b.y1 - b.y0 + 1, c = document.createElement('canvas'); c.width = cw; c.height = ch; const x = c.getContext('2d'), im = x.createImageData(cw, ch);
    for (let y = 0; y < ch; y++) for (let xx = 0; xx < cw; xx++) { const s = ((y + b.y0) * w + xx + b.x0), k = s * 4, o = (y * cw + xx) * 4; im.data[o] = P.d.data[k]; im.data[o + 1] = P.d.data[k + 1]; im.data[o + 2] = P.d.data[k + 2]; im.data[o + 3] = sel[s]; }
    x.putImageData(im, 0, 0); const blob = await canvasToBlob(c, 'image/png');
    if (cut) { const hole = new Uint8Array(sel.length); for (let i = 0; i < hole.length; i++) hole[i] = sel[i] > 20 ? 1 : 0; busy('Mengisi bekas potongan…'); await tick(); inpaint(P.d.data, hole, 3); show(P.d); busy(); await commitPix(); }
    const id = await putBlob(blob); const url = URL.createObjectURL(blob); const img = await loadFImg(url);
    img.set({ left: b.x0, top: b.y0, originX: 'left', originY: 'top', blobId: id, nm: cut ? 'Potongan' : 'Salinan seleksi' });
    ED.c.add(img); setSel(null); setTool('select'); ED.c.setActiveObject(img); ED.c.requestRenderAll(); toast(cut ? 'Dipotong ke lapisan baru' : 'Disalin ke lapisan baru (Ctrl+J)');
  }

  /* ---------- kursor & pratinjau ---------- */
  function drawTop() {
    const c = ED.c; if (!c) return; const ctx = c.contextTop; c.clearContext(ctx); const v = c.viewportTransform, z = c.getZoom();
    ctx.save(); ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]); ctx.lineWidth = 1.5 / z;
    const t = ED.tool;
    if (ST && ST.pts && ST.pts.length && (t === 'spotheal' || t === 'remove' || t === 'healbrush' || t === 'quicksel' || t === 'selbrush')) {
      ctx.strokeStyle = t === 'quicksel' || t === 'selbrush' ? 'rgba(243,146,0,.45)' : 'rgba(255,40,40,.45)'; ctx.lineWidth = O.brush; ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath(); ST.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); if (ST.pts.length === 1) ctx.lineTo(ST.pts[0].x + 0.1, ST.pts[0].y); ctx.stroke(); ctx.lineWidth = 1.5 / z;
    }
    if (ST && ST.pts && (t === 'lasso' || t === 'maglasso')) { ctx.strokeStyle = '#fff'; ctx.setLineDash([6 / z, 4 / z]); ctx.beginPath(); ST.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); ctx.strokeStyle = '#000'; ctx.lineDashOffset = 6 / z; ctx.stroke(); }
    if (poly && poly.length) { ctx.strokeStyle = '#fff'; ctx.setLineDash([6 / z, 4 / z]); ctx.beginPath(); poly.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); if (cursor) ctx.lineTo(cursor.x, cursor.y); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#f39200'; ctx.beginPath(); ctx.arc(poly[0].x, poly[0].y, 5 / z, 0, 7); ctx.fill(); }
    if (ST && ST.rect) { const r = ST.rect; ctx.strokeStyle = '#f39200'; ctx.setLineDash([8 / z, 5 / z]); ctx.strokeRect(Math.min(r.x0, r.x1), Math.min(r.y0, r.y1), Math.abs(r.x1 - r.x0), Math.abs(r.y1 - r.y0)); }
    if (cursor && BRUSH.includes(t)) { ctx.setLineDash([]); ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(cursor.x, cursor.y, O.brush / 2, 0, 7); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(cursor.x, cursor.y, O.brush / 2 + 1.5 / z, 0, 7); ctx.stroke(); }
    if (t === 'healbrush' && O.healSrc) { const s = ST && ST.off && cursor ? { x: cursor.x + ST.off.x, y: cursor.y + ST.off.y } : O.healSrc; ctx.setLineDash([]); ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(s.x - 8 / z, s.y); ctx.lineTo(s.x + 8 / z, s.y); ctx.moveTo(s.x, s.y - 8 / z); ctx.lineTo(s.x, s.y + 8 / z); ctx.stroke(); }
    ctx.restore();
  }

  /* ---------- event mouse ---------- */
  const modeOf = e => e.shiftKey ? 'add' : e.altKey ? 'sub' : O.mode;
  async function down(e, p) {
    const t = ED.tool;
    if (t === 'crange') { await crSample(p, e.altKey ? 'sub' : e.shiftKey ? 'add' : O.crPick); return; }
    if (t === 'levels') { if (LV && LV.pick) await lvPick(p); return; }
    if (t === 'huesat') return;
    await flat();
    if (t === 'wand') { const P = await pix(); setSel(wandMask(P, p.x, p.y, O.tol, O.contig), modeOf(e)); return; }
    if (t === 'polylasso') { if (!poly) poly = []; if (poly.length > 2 && Math.hypot(p.x - poly[0].x, p.y - poly[0].y) < 10 / ED.c.getZoom()) { finishPoly(e); return; } poly.push({ x: p.x, y: p.y }); drawTop(); renderProps(); return; }
    if (t === 'healbrush' && (e.altKey || O.setSrc)) { O.healSrc = { x: p.x, y: p.y }; O.setSrc = false; drawTop(); renderProps(); toast('Sumber diambil. Sekarang sapukan di area yang mau diperbaiki.'); return; }
    if (t === 'healbrush' && !O.healSrc) { toast('Tentukan sumber dulu: Alt+klik (PC) atau tombol "Ambil sumber"', 4000); return; }
    if (t === 'patch') { if (!sel) { toast('Buat seleksi dulu di area yang mau diperbaiki, lalu seret ke area sumber', 4500); return; } ST = { patch: true, x: p.x, y: p.y }; patchOff = { x: 0, y: 0 }; return; }
    ST = { mode: modeOf(e), pts: [{ x: p.x, y: p.y }] };
    if (t === 'objsel') ST = { mode: modeOf(e), rect: { x0: p.x, y0: p.y, x1: p.x, y1: p.y } };
    if (t === 'healbrush') { const P = await pix(); ST.src = new Uint8ClampedArray(P.d.data); ST.off = { x: O.healSrc.x - p.x, y: O.healSrc.y - p.y }; ST.mask = newMask(); dab(P, p); show(P.d); }
    if (t === 'maglasso') { ST.g = await gradMap(); ST.pts = [snap(ST.g, p, 6)]; }
    drawTop();
  }
  function dab(P, p) { // healing brush: salin tekstur sumber selama disapukan
    const w = W(), h = H(), r = O.brush / 2, d = P.d.data, s = ST.src;
    for (let y = Math.floor(p.y - r); y <= p.y + r; y++) for (let x = Math.floor(p.x - r); x <= p.x + r; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h || (x - p.x) ** 2 + (y - p.y) ** 2 > r * r) continue; const i = y * w + x; if (ST.mask[i]) continue; ST.mask[i] = 255;
      const sx = clamp(Math.round(x + ST.off.x), 0, w - 1), sy = clamp(Math.round(y + ST.off.y), 0, h - 1), k = i * 4, sk = (sy * w + sx) * 4; d[k] = s[sk]; d[k + 1] = s[sk + 1]; d[k + 2] = s[sk + 2]; }
  }
  async function move(e, p) {
    cursor = { x: p.x, y: p.y };
    if (!ST) { drawTop(); return; }
    const t = ED.tool;
    if (ST.patch) { patchOff = { x: Math.round(p.x - ST.x), y: Math.round(p.y - ST.y) }; ED.c.requestRenderAll(); return; }
    if (ST.rect) { ST.rect.x1 = p.x; ST.rect.y1 = p.y; drawTop(); return; }
    if (!ST.pts) return; const last = ST.pts[ST.pts.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) < Math.max(2, O.brush / 6) / (BRUSH.includes(t) ? 1 : 3)) { drawTop(); return; }
    let q = { x: p.x, y: p.y }; if (t === 'maglasso') q = snap(ST.g, q, 6);
    if (t === 'healbrush') { const P = ED.pix; const n = Math.ceil(Math.hypot(q.x - last.x, q.y - last.y) / Math.max(1, O.brush / 6)); for (let k = 1; k <= n; k++) dab(P, { x: last.x + (q.x - last.x) * k / n, y: last.y + (q.y - last.y) * k / n }); show(P.d); }
    ST.pts.push(q); drawTop();
  }
  async function up(e) {
    const t = ED.tool, s = ST; ST = null; if (!s) return;
    try {
      if (s.patch) { const off = patchOff; patchOff = null; ED.c.requestRenderAll(); if (!off || (!off.x && !off.y)) return;
        busy('Menambal (patch)…'); await tick(); const P = await pix(); const src = new Uint8ClampedArray(P.d.data); healBlend(P.d.data, src, sel, off.x, off.y); show(P.d); busy(); await commitPix(); return; }
      if (t === 'objsel') { const P = await pix(); busy('Mencari objek…'); await tick(); const m = objMask(P, s.rect); busy(); drawTop(); if (!m) { toast('Objek tidak ditemukan. Tarik kotak lebih rapat ke objeknya.'); return; } setSel(m, s.mode); return; }
      if (t === 'quicksel') { const P = await pix(); busy('Menyeleksi…'); await tick(); const m = quickMask(P, s.pts, Math.max(2, Math.round(O.brush / 2)), O.tol); busy(); drawTop(); setSel(m, s.mode === 'new' && sel && e && !e.altKey ? 'add' : s.mode); return; }
      if (t === 'selbrush') { const m = strokeMask(s.pts, O.brush / 2); drawTop(); setSel(m, s.mode === 'new' ? 'add' : s.mode); return; }
      if (t === 'lasso' || t === 'maglasso') { drawTop(); if (s.pts.length < 3) return; setSel(polyMask(s.pts), s.mode); return; }
      if (t === 'spotheal' || t === 'remove') {
        const m = strokeMask(s.pts, O.brush / 2 + 2); busy(t === 'remove' ? 'Menghapus objek…' : 'Memperbaiki…'); await tick();
        const P = await pix(); const hole = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) hole[i] = m[i] ? 1 : 0;
        inpaint(P.d.data, hole, t === 'remove' ? 3 : 2); show(P.d); busy(); drawTop(); await commitPix(); return; }
      if (t === 'healbrush') { const P = ED.pix; busy('Menyatukan warna…'); await tick(); const m = s.mask, g = boxBlur(m, W(), H(), 1); for (let i = 0; i < m.length; i++) m[i] = Math.max(m[i], clamp(Math.round(g[i]), 0, 255));
        P.d.data.set(s.src); healBlend(P.d.data, s.src, m, Math.round(s.off.x), Math.round(s.off.y)); show(P.d); busy(); drawTop(); await commitPix(); return; }
    } catch (x) { busy(); console.error(x); toast('Gagal: ' + x.message); }
  }
  function finishPoly(e) { const pts = poly; poly = null; drawTop(); if (pts && pts.length > 2) setSel(polyMask(pts), e ? modeOf(e) : O.mode); else renderProps(); }

  /* ---------- Rentang Warna (Color Range) ---------- */
  async function crSample(p, how) {
    const P = await flat(), x = clamp(Math.round(p.x), 0, W() - 1), y = clamp(Math.round(p.y), 0, H() - 1), k = (y * W() + x) * 4, c = [P.d.data[k], P.d.data[k + 1], P.d.data[k + 2]];
    if (how === 'sub') O.crMinus.push(c); else if (how === 'add') O.cr.push(c); else { O.cr = [c]; O.crMinus = []; }
    renderProps();
  }
  function crMask(P) {
    const d = P.d.data, n = W() * H(), m = new Uint8Array(n), F = Math.max(1, O.fuzz) * 1.1;
    for (let i = 0; i < n; i++) { const k = i * 4; let best = 1e9; for (const c of O.cr) { const e = Math.sqrt((d[k] - c[0]) ** 2 + (d[k + 1] - c[1]) ** 2 + (d[k + 2] - c[2]) ** 2); if (e < best) best = e; }
      let v = clamp(1 - best / F, 0, 1); if (v > 0.5) v = 1; else v = v * 2;
      for (const c of O.crMinus) { const e = Math.sqrt((d[k] - c[0]) ** 2 + (d[k + 1] - c[1]) ** 2 + (d[k + 2] - c[2]) ** 2); v *= clamp(e / F, 0, 1); }
      m[i] = Math.round((O.crInv ? 1 - v : v) * 255); }
    return m;
  }
  async function crPreview() {
    const cv = $('#crPrev'); if (!cv) return; const P = await pix(); const w = W(), h = H(), s = Math.min(1, 220 / Math.max(w, h)); cv.width = Math.round(w * s); cv.height = Math.round(h * s);
    const x = cv.getContext('2d'), im = x.createImageData(cv.width, cv.height);
    if (!O.cr.length) { x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height); return; }
    const m = crMask(P); for (let y = 0; y < cv.height; y++) for (let xx = 0; xx < cv.width; xx++) { const v = m[Math.min(h - 1, Math.floor(y / s)) * w + Math.min(w - 1, Math.floor(xx / s))], o = (y * cv.width + xx) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = v; im.data[o + 3] = 255; }
    x.putImageData(im, 0, 0);
  }

  /* ---------- Hue/Saturation ---------- */
  const RANGES = [['master', 'Master', null], ['red', 'Merah', 0], ['yellow', 'Kuning', 60], ['green', 'Hijau', 120], ['cyan', 'Cyan', 180], ['blue', 'Biru', 240], ['magenta', 'Magenta', 300]];
  let HS = null, LV = null, prevRaf = 0;
  function hsInit() { HS = { range: 'master', colorize: false, cz: { h: 0, s: 25, l: 0 } }; RANGES.forEach(([k]) => HS[k] = { h: 0, s: 0, l: 0 }); }
  function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
    if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; }
  function hue2(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
  function hsl2rgb(h, s, l) { h = ((h % 360) + 360) % 360 / 360; if (!s) return [l * 255, l * 255, l * 255]; const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [hue2(p, q, h + 1 / 3) * 255, hue2(p, q, h) * 255, hue2(p, q, h - 1 / 3) * 255]; }
  const rw = (h, c) => { let d = Math.abs(h - c) % 360; if (d > 180) d = 360 - d; return d <= 15 ? 1 : d >= 45 ? 0 : (45 - d) / 30; };
  function hsApply(src, out) {
    const n = src.length / 4, m = HS.master; const anyR = RANGES.slice(1).some(([k]) => HS[k].h || HS[k].s || HS[k].l);
    for (let i = 0; i < n; i++) { const a = sel ? sel[i] / 255 : 1; const k = i * 4; if (!a) { out[k] = src[k]; out[k + 1] = src[k + 1]; out[k + 2] = src[k + 2]; out[k + 3] = src[k + 3]; continue; }
      let [h, s, l] = rgb2hsl(src[k], src[k + 1], src[k + 2]); let dh = m.h, ds = m.s, dl = m.l, rgb;
      if (HS.colorize) { rgb = hsl2rgb(HS.cz.h, HS.cz.s / 100, l); dl = HS.cz.l; }
      else { if (anyR && s > 0.02) for (let j = 1; j < RANGES.length; j++) { const [key, , c] = RANGES[j], p = HS[key]; if (!p.h && !p.s && !p.l) continue; const wgt = rw(h, c); if (!wgt) continue; dh += p.h * wgt; ds += p.s * wgt; dl += p.l * wgt; }
        s = clamp(s * (1 + ds / 100), 0, 1); rgb = (dh || ds) ? hsl2rgb(h + dh, s, l) : [src[k], src[k + 1], src[k + 2]]; }
      for (let c = 0; c < 3; c++) { let v = rgb[c]; if (dl > 0) v = v + (255 - v) * dl / 100; else if (dl < 0) v = v * (1 + dl / 100); out[k + c] = src[k + c] * (1 - a) + v * a; }
      out[k + 3] = src[k + 3]; }
  }
  /* ---------- Levels ---------- */
  function lvInit() { const ch = () => ({ ib: 0, g: 1, iw: 255, ob: 0, ow: 255 }); LV = { ch: 'rgb', rgb: ch(), r: ch(), g: ch(), b: ch(), pick: null }; }
  function lut(p) { const t = new Uint8ClampedArray(256); for (let x = 0; x < 256; x++) { let v = clamp((x - p.ib) / Math.max(1, p.iw - p.ib), 0, 1); v = Math.pow(v, 1 / p.g); t[x] = p.ob + v * (p.ow - p.ob); } return t; }
  function lvApply(src, out) {
    const L = lut(LV.rgb), R = lut(LV.r), G = lut(LV.g), B = lut(LV.b), n = src.length / 4;
    for (let i = 0; i < n; i++) { const k = i * 4, a = sel ? sel[i] / 255 : 1; const r = L[R[src[k]]], g = L[G[src[k + 1]]], b = L[B[src[k + 2]]];
      out[k] = src[k] * (1 - a) + r * a; out[k + 1] = src[k + 1] * (1 - a) + g * a; out[k + 2] = src[k + 2] * (1 - a) + b * a; out[k + 3] = src[k + 3]; }
  }
  function histo(src) { const ch = LV.ch, hs = new Uint32Array(256), n = src.length / 4; for (let i = 0; i < n; i++) { if (sel && sel[i] < 128) continue; const k = i * 4; const v = ch === 'r' ? src[k] : ch === 'g' ? src[k + 1] : ch === 'b' ? src[k + 2] : Math.round(src[k] * 0.3 + src[k + 1] * 0.59 + src[k + 2] * 0.11); hs[v]++; } return hs; }
  function drawHisto() { const cv = $('#lvHist'); if (!cv || !ADJ_ORIG) return; const hs = histo(ADJ_ORIG.data); const x = cv.getContext('2d'); cv.width = 256; cv.height = 90; x.fillStyle = '#1d1f22'; x.fillRect(0, 0, 256, 90); let mx = 0; for (let i = 0; i < 256; i++) mx = Math.max(mx, hs[i]); const sorted = Array.from(hs).sort((a, b) => b - a); mx = Math.min(mx, sorted[3] * 1.2 || mx);
    x.fillStyle = { rgb: '#ddd', r: '#ff6b6b', g: '#6bdc8b', b: '#6ba8ff' }[LV.ch]; for (let i = 0; i < 256; i++) { const hh = Math.min(90, hs[i] / (mx || 1) * 90); x.fillRect(i, 90 - hh, 1, hh); } }
  function autoLevels() { const src = ADJ_ORIG.data, n = src.length / 4; ['r', 'g', 'b'].forEach((c, ci) => { const hs = new Uint32Array(256); let tot = 0; for (let i = 0; i < n; i++) { if (sel && sel[i] < 128) continue; hs[src[i * 4 + ci]]++; tot++; } const cut = tot * 0.001; let s = 0, lo = 0, hi = 255; for (lo = 0; lo < 255; lo++) { s += hs[lo]; if (s > cut) break; } s = 0; for (hi = 255; hi > 0; hi--) { s += hs[hi]; if (s > cut) break; } LV[c].ib = lo; LV[c].iw = Math.max(lo + 2, hi); }); }
  async function lvPick(p) { const x = clamp(Math.round(p.x), 0, W() - 1), y = clamp(Math.round(p.y), 0, H() - 1), k = (y * W() + x) * 4, s = ADJ_ORIG.data, v = [s[k], s[k + 1], s[k + 2]], mode = LV.pick; LV.pick = null;
    ['r', 'g', 'b'].forEach((c, i) => { const P = LV[c]; if (mode === 'black') P.ib = Math.min(v[i], P.iw - 2); else if (mode === 'white') P.iw = Math.max(v[i], P.ib + 2); else { const t = (v[0] + v[1] + v[2]) / 3, V = clamp((v[i] - P.ib) / (P.iw - P.ib), 0.01, 0.99), T = clamp((t - P.ib) / (P.iw - P.ib), 0.01, 0.99); P.g = clamp(Math.log(V) / Math.log(T), 0.1, 9.99); } });
    LV.ch = 'rgb'; renderProps(); preview(); toast('Titik ' + ({ black: 'hitam', gray: 'abu-abu', white: 'putih' }[mode]) + ' diambil'); }

  let ADJ_ORIG = null;
  async function adjOpen(kind) { const P = await flat(); ADJ_ORIG = new ImageData(new Uint8ClampedArray(P.d.data), P.d.width, P.d.height); if (kind === 'huesat') hsInit(); else lvInit(); }
  function preview() { cancelAnimationFrame(prevRaf); prevRaf = requestAnimationFrame(() => { if (!ADJ_ORIG || !ED.pix) return; const out = ED.pix.d; (ED.tool === 'huesat' ? hsApply : lvApply)(ADJ_ORIG.data, out.data); show(out); }); }
  async function adjOk() { if (!ADJ_ORIG) return; cancelAnimationFrame(prevRaf); (ED.tool === 'huesat' ? hsApply : lvApply)(ADJ_ORIG.data, ED.pix.d.data); show(ED.pix.d); ADJ_ORIG = null; await commitPix(); setTool('select'); toast('Diterapkan'); }
  function adjCancel() { if (!ADJ_ORIG) return; cancelAnimationFrame(prevRaf); ED.pix.d.data.set(ADJ_ORIG.data); show(ED.pix.d); ADJ_ORIG = null; }

  /* ---------- panel pengaturan ---------- */
  const chip = (attr, val, cur, label) => `<button data-px="${attr}" data-v="${val}" class="${cur === val ? 'on' : ''}">${label}</button>`;
  const r2 = (k, label, v, min, max, step = 1) => `<div class="row"><span class="lbl">${label}</span><input type="range" data-pxr="${k}" min="${min}" max="${max}" step="${step}" value="${v}"><span data-pxv="${k}">${v}</span></div>`;
  function selActions() {
    if (!sel) return '';
    return `<h4>Seleksi aktif</h4><div class="row"><button class="btn" data-pxa="none">Batal pilih</button><button class="btn" data-pxa="inv">Balik</button><button class="btn" data-pxa="all">Pilih semua</button></div>
      <div class="row"><button class="btn" data-pxa="grow">Perluas</button><button class="btn" data-pxa="shrink">Persempit</button><button class="btn" data-pxa="feather">Haluskan tepi</button></div>
      <div class="row"><button class="btn pri" data-pxa="fill">Hapus isi (otomatis)</button><button class="btn" data-pxa="color">Isi warna</button><button class="btn" data-pxa="copy">Salin ke lapisan</button><button class="btn" data-pxa="cut">Potong ke lapisan</button></div>
      <div class="row"><button class="btn" data-pxa="huesat">Hue/Saturasi…</button><button class="btn" data-pxa="levels">Levels…</button></div>
      <p class="hint">Ctrl+D batal · Ctrl+Shift+I balik · Ctrl+J salin ke lapisan · Delete hapus isi</p>`;
  }
  function props(t) {
    if (SEL[t] && t !== 'crange') {
      let h = `<h4>${SEL[t][0]}</h4><div class="row"><span class="lbl">Mode</span><div class="chips">${chip('mode', 'new', O.mode, 'Baru')}${chip('mode', 'add', O.mode, 'Tambah')}${chip('mode', 'sub', O.mode, 'Kurangi')}</div></div>`;
      if (t === 'wand' || t === 'quicksel') h += r2('tol', 'Toleransi', O.tol, 0, 120);
      if (t === 'wand') h += `<label class="chk"><input type="checkbox" data-pxc="contig" ${O.contig ? 'checked' : ''}> Bersebelahan saja (contiguous)</label>`;
      if (t === 'quicksel' || t === 'selbrush') h += r2('brush', 'Ukuran kuas', O.brush, 4, 300);
      h += `<p class="hint">${{ objsel: 'Tarik kotak mengelilingi objek; aplikasi mencari objek di dalamnya.', quicksel: 'Sapukan di area yang mau dipilih. Shift = tambah, Alt = kurangi.', wand: 'Klik warna yang mau dipilih. Shift = tambah, Alt = kurangi.', selbrush: 'Lukis area seleksi. Mode Kurangi untuk menghapus seleksi.', lasso: 'Tarik garis mengelilingi area.', polylasso: 'Klik titik-titik sudut. Klik titik pertama, tombol Selesai, atau Enter untuk menutup.', maglasso: 'Tarik di sepanjang tepi objek; garis menempel ke tepi.' }[t]}</p>`;
      if (t === 'polylasso' && poly && poly.length) h += `<div class="row"><button class="btn pri" data-pxa="polyDone">Selesai (${poly.length} titik)</button><button class="btn" data-pxa="polyUndo">Hapus titik terakhir</button><button class="btn" data-pxa="polyCancel">Batal</button></div>`;
      return h + selActions();
    }
    if (t === 'crange') return `<h4>Rentang Warna (Color Range)</h4><div class="row"><span class="lbl">Pipet</span><div class="chips">${chip('crPick', 'new', O.crPick, 'Ambil')}${chip('crPick', 'add', O.crPick, '＋ Tambah')}${chip('crPick', 'sub', O.crPick, '− Kurangi')}</div></div>
      ${r2('fuzz', 'Fuzziness', O.fuzz, 0, 200)}<label class="chk"><input type="checkbox" data-pxc="crInv" ${O.crInv ? 'checked' : ''}> Balik (Invert)</label>
      <div class="row"><canvas id="crPrev" class="crprev"></canvas><span class="sw">${O.cr.map(c => `<button style="background:rgb(${c})" disabled></button>`).join('')}</span></div>
      <p class="hint">${O.cr.length ? 'Klik gambar untuk mengganti/menambah warna. Putih = terpilih.' : 'Klik warna di gambar yang mau dipilih.'}</p>
      <div class="row"><button class="btn pri" data-pxa="crOk" ${O.cr.length ? '' : 'disabled'}>OK</button><select data-pxs="crMode"><option value="new">Seleksi baru</option><option value="add">Tambah ke seleksi</option><option value="sub">Kurangi dari seleksi</option></select><button class="btn" data-pxa="crReset">Reset</button></div>`;
    if (HEAL[t]) {
      let h = `<h4>${HEAL[t][0]}</h4>`;
      if (t !== 'patch') h += r2('brush', 'Ukuran kuas', O.brush, 4, 300);
      if (t === 'healbrush') h += `<div class="row"><button class="btn ${O.setSrc ? 'pri' : ''}" data-pxa="setSrc">🎯 Ambil sumber</button><span class="hint">${O.healSrc ? 'Sumber sudah diambil.' : 'Belum ada sumber.'}</span></div>`;
      h += `<p class="hint">${{ spotheal: 'Sapukan di noda/cacat kecil; diperbaiki otomatis dari sekitarnya.', remove: 'Sapukan menutupi objek yang mau dihapus; diisi otomatis.', healbrush: 'Alt+klik (atau Ambil sumber) di area bagus, lalu sapukan di area rusak. Warna disesuaikan otomatis.', patch: 'Buat seleksi di area rusak (pakai Laso dll), lalu seret seleksinya ke area bagus yang mau dipakai.' }[t]}</p>`;
      return h + selActions();
    }
    if ((t === 'huesat' && !HS) || (t === 'levels' && !LV)) return '<p class="hint">Memuat…</p>';
    if (t === 'huesat') {
      const p = HS.colorize ? HS.cz : HS[HS.range];
      return `<h4>Hue/Saturation${sel ? ' (di seleksi)' : ''}</h4>
        ${HS.colorize ? '' : `<div class="chips hs">${RANGES.map(([k, l]) => chip('range', k, HS.range, l)).join('')}</div>`}
        ${r2('hs.h', 'Hue', p.h, HS.colorize ? 0 : -180, HS.colorize ? 360 : 180)}${r2('hs.s', 'Saturation', p.s, HS.colorize ? 0 : -100, 100)}${r2('hs.l', 'Lightness', p.l, -100, 100)}
        <label class="chk"><input type="checkbox" data-pxc="colorize" ${HS.colorize ? 'checked' : ''}> Colorize</label>
        <div class="spec"><i style="background:linear-gradient(90deg,${[0, 60, 120, 180, 240, 300, 360].map(x => `hsl(${x},100%,50%)`).join(',')})"></i><i style="background:linear-gradient(90deg,${[0, 60, 120, 180, 240, 300, 360].map(x => `hsl(${HS.colorize ? HS.cz.h : x + (HS.master.h)},100%,50%)`).join(',')})"></i></div>
        <div class="row"><button class="btn pri" data-pxa="ok">OK</button><button class="btn" data-pxa="cancel">Batal</button><button class="btn" data-pxa="hsReset">Reset</button></div>`;
    }
    if (t === 'levels') {
      const p = LV[LV.ch];
      return `<h4>Levels${sel ? ' (di seleksi)' : ''}</h4><div class="row"><span class="lbl">Kanal</span><div class="chips">${chip('ch', 'rgb', LV.ch, 'RGB')}${chip('ch', 'r', LV.ch, 'Merah')}${chip('ch', 'g', LV.ch, 'Hijau')}${chip('ch', 'b', LV.ch, 'Biru')}</div></div>
        <canvas id="lvHist" class="hist"></canvas>
        ${r2('lv.ib', 'Input hitam', p.ib, 0, 253)}${r2('lv.g', 'Gamma', p.g, 0.1, 9.99, 0.01)}${r2('lv.iw', 'Input putih', p.iw, 2, 255)}${r2('lv.ob', 'Output hitam', p.ob, 0, 255)}${r2('lv.ow', 'Output putih', p.ow, 0, 255)}
        <div class="row"><span class="lbl">Pipet</span><button class="btn ${LV.pick === 'black' ? 'pri' : ''}" data-pxa="pkBlack">⚫ Hitam</button><button class="btn ${LV.pick === 'gray' ? 'pri' : ''}" data-pxa="pkGray">◐ Abu</button><button class="btn ${LV.pick === 'white' ? 'pri' : ''}" data-pxa="pkWhite">⚪ Putih</button></div>
        <div class="row"><button class="btn pri" data-pxa="ok">OK</button><button class="btn" data-pxa="cancel">Batal</button><button class="btn" data-pxa="auto">Auto</button><button class="btn" data-pxa="lvReset">Reset</button></div>`;
    }
    return '';
  }
  function afterProps() { if (ED.tool === 'levels') drawHisto(); if (ED.tool === 'crange') crPreview(); }
  async function input(e) {
    const el = e.target, k = el.dataset.pxr; if (!k) { if (el.dataset.pxc) { const c = el.dataset.pxc; if (c === 'colorize') { HS.colorize = el.checked; renderProps(); preview(); } else { O[c] = el.checked; if (c === 'crInv') crPreview(); } } return; }
    const v = +el.value; const lab = $(`[data-pxv="${k}"]`); if (lab) lab.textContent = v;
    if (k.startsWith('hs.')) { (HS.colorize ? HS.cz : HS[HS.range])[k.slice(3)] = v; preview(); return; }
    if (k.startsWith('lv.')) { LV[LV.ch][k.slice(3)] = v; preview(); return; }
    O[k] = v; if (k === 'fuzz' && e.type === 'change') crPreview(); if (k === 'brush') drawTop();
  }
  async function click(e) {
    const c = e.target.closest('[data-px]'); if (c) { const a = c.dataset.px, v = c.dataset.v;
      if (a === 'mode') O.mode = v; else if (a === 'crPick') O.crPick = v; else if (a === 'range') HS.range = v; else if (a === 'ch') { LV.ch = v; } renderProps(); return true; }
    const b = e.target.closest('[data-pxa]'); if (!b) return false; const a = b.dataset.pxa;
    switch (a) {
      case 'none': setSel(null); break; case 'inv': invert(); break; case 'all': selAll(); break;
      case 'grow': { const v = await ask('Perluas seleksi (piksel)', '8', { type: 'number', ok: 'Perluas' }); if (v) grow(+v); break; }
      case 'shrink': { const v = await ask('Persempit seleksi (piksel)', '8', { type: 'number', ok: 'Persempit' }); if (v) grow(-v); break; }
      case 'feather': { const v = await ask('Haluskan tepi / feather (piksel)', '6', { type: 'number', ok: 'Haluskan' }); if (v) feather(+v); break; }
      case 'fill': contentFill(); break; case 'color': fillColor(); break; case 'copy': toLayer(false); break; case 'cut': toLayer(true); break;
      case 'huesat': setTool('huesat'); break; case 'levels': setTool('levels'); break;
      case 'polyDone': finishPoly(null); break; case 'polyUndo': if (poly) { poly.pop(); if (!poly.length) poly = null; drawTop(); renderProps(); } break; case 'polyCancel': poly = null; drawTop(); renderProps(); break;
      case 'setSrc': O.setSrc = !O.setSrc; renderProps(); break;
      case 'crOk': { const P = await pix(); setSel(crMask(P), ($('[data-pxs="crMode"]') || {}).value || 'new'); setTool('select'); break; }
      case 'crReset': O.cr = []; O.crMinus = []; renderProps(); break;
      case 'ok': adjOk(); break; case 'cancel': adjCancel(); setTool('select'); break;
      case 'hsReset': hsInit(); renderProps(); preview(); break; case 'lvReset': lvInit(); renderProps(); preview(); break;
      case 'auto': autoLevels(); LV.ch = 'rgb'; renderProps(); preview(); break;
      case 'pkBlack': LV.pick = 'black'; renderProps(); toast('Klik titik paling hitam di gambar'); break;
      case 'pkGray': LV.pick = 'gray'; renderProps(); toast('Klik titik abu-abu netral di gambar'); break;
      case 'pkWhite': LV.pick = 'white'; renderProps(); toast('Klik titik paling putih di gambar'); break;
    }
    return true;
  }
  async function enter(t, prev) { // dipanggil saat ganti alat
    if ((prev === 'huesat' || prev === 'levels') && ADJ_ORIG && t !== prev) adjCancel();
    if (prev === 'polylasso' && t !== prev) poly = null;
    if ((t === 'huesat' || t === 'levels') && !ADJ_ORIG) { await adjOpen(t); renderProps(); }
    cursor = null; drawTop();
  }
  function reset() { sel = null; selCanvas = null; ST = null; poly = null; grad = null; patchOff = null; ADJ_ORIG = null; O.healSrc = null; ED.pix = null; }
  function key(e) {
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && k === 'd') { setSel(null); return true; }
    if (ctrl && e.shiftKey && k === 'i') { invert(); return true; }
    if (ctrl && k === 'j') { toLayer(false); return true; }
    if (ctrl && k === 'u') { setTool('huesat'); return true; }
    if (ctrl && k === 'l') { setTool('levels'); return true; }
    if (ctrl && k === 'a') { selAll(); return true; }
    if (ctrl) return false;
    if ((k === 'delete' || k === 'backspace') && sel && !ED.c.getActiveObject()) { contentFill(); return true; }
    if (k === 'enter' && poly) { finishPoly(null); return true; }
    if (k === 'escape') { if (poly) { poly = null; drawTop(); renderProps(); } else if (ADJ_ORIG) { adjCancel(); setTool('select'); } else setSel(null); return true; }
    if (k === '[' || k === ']') { O.brush = clamp(O.brush + (k === ']' ? 1 : -1) * Math.max(2, Math.round(O.brush * 0.15)), 2, 400); drawTop(); renderProps(); return true; }
    const cyc = { w: ['objsel', 'quicksel', 'wand'], l: ['lasso', 'polylasso', 'maglasso', 'selbrush'], j: ['spotheal', 'remove', 'healbrush', 'patch'] }[k];
    if (cyc) { const i = cyc.indexOf(ED.tool); setTool(cyc[(i + 1) % cyc.length]); return true; }
    return false;
  }
  return { SEL, HEAL, ADJ, owns, down, move, up, props, afterProps, input, click, enter, reset, key, drawOverlay, hasSel, loadBase, drawTop, isBrushOrSel: t => owns(t) };
})();

/* =========================================================
   EDIT VEKTOR (halaman PDF vektor): isi/garis, mm, ratakan, group, warna dokumen
   ========================================================= */
const MMF = 25.4 / 72;
function vecOnlyRaster() {
  menu('Alat ini untuk gambar (piksel)', [
    { label: 'Jadikan versi gambar (raster)', sub: 'Versi vektor tetap disimpan; bisa kembali lewat pilihan versi', fn: rasterizeVersion },
    { label: 'Batal' }]);
}
async function rasterizeVersion() {
  await saveEdit(); busy('Mengubah jadi gambar…'); const b = await flatten(ED.v); const { w, h } = await imgSize(b); busy();
  const n = ED.pg.versions.filter(v => v.name.startsWith('Gambar')).length + 1;
  ED.pg.versions.push({ id: uid(), name: `Gambar ${n}`, blobId: await putBlob(b), w, h, edit: null });
  ED.pg.active = ED.pg.versions.length - 1; await savePage(ED.pg); ED.thumbDirty = true; await loadVersion(); toast(`Versi "Gambar ${n}" dibuat. Alat piksel sekarang bisa dipakai.`);
}
const vsw = attr => `<div class="sw">${SW.map(c => `<button data-vf="${attr}" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}<button data-vf="${attr}" data-c="none" class="none" aria-label="Tanpa warna"></button><input type="color" data-vfin="${attr}" aria-label="Warna lain"></div>`;
function vWalk(objs, fn) { objs.forEach(o => { fn(o); if (o.type === 'group' && o._objects) vWalk(o._objects, fn); }); }
function vecPanel(sel) {
  const a = ED.c.getActiveObject(); if (!a) return ''; const o = sel[0], b = a.getBoundingRect(true, true), mm = v => Math.round(v * MMF * 100) / 100;
  const f = vHex(o.type === 'group' ? (o._objects.find(x => vIsCol(x.fill)) || {}).fill : o.fill), st = vHex(o.type === 'group' ? (o._objects.find(x => vIsCol(x.stroke)) || {}).stroke : o.stroke);
  return `<hr><h4>Vektor</h4>
    <div class="row"><span class="lbl">Isi</span><span class="hint">${f || 'tanpa isi'}</span></div>${vsw('fill')}
    <div class="row"><span class="lbl">Garis</span><span class="hint">${st || 'tanpa garis'}</span></div>${vsw('stroke')}
    <div class="row"><span class="lbl">Tebal garis</span><input type="number" data-vp="strokeWidth" min="0" step="0.25" value="${Math.round((o.strokeWidth || 0) * 100) / 100}" style="width:90px"> pt</div>
    <div class="grid2"><label>X <input type="number" data-vt="x" step="0.1" value="${mm(b.left)}"></label><label>Y <input type="number" data-vt="y" step="0.1" value="${mm(b.top)}"></label><label>L <input type="number" data-vt="w" step="0.1" value="${mm(b.width)}"></label><label>T <input type="number" data-vt="h" step="0.1" value="${mm(b.height)}"></label></div>
    <label class="chk"><input type="checkbox" data-vt="ratio" ${LS.get('vk-ratio', true) ? 'checked' : ''}> Rasio tetap (mm)</label>
    <div class="row icons"><button class="btn" data-val="l" title="Rata kiri">⇤</button><button class="btn" data-val="ch" title="Tengah">↔</button><button class="btn" data-val="r" title="Rata kanan">⇥</button><button class="btn" data-val="t" title="Rata atas">⤒</button><button class="btn" data-val="cv" title="Tengah vertikal">↕</button><button class="btn" data-val="b" title="Rata bawah">⤓</button>${sel.length > 2 ? '<button class="btn" data-val="dh" title="Jarak sama">⋯</button><button class="btn" data-val="dv" title="Jarak sama">⋮</button>' : ''}</div>
    <div class="row">${sel.length > 1 ? '<button class="btn" data-va="group">Group (Ctrl+G)</button>' : ''}${o.type === 'group' && sel.length === 1 ? '<button class="btn" data-va="ungroup">Ungroup</button>' : ''}<button class="btn" data-va="samefill">Pilih isi sama</button><button class="btn" data-va="samestroke">Pilih garis sama</button></div>`;
}
function vApply(objs, k, val) { objs.forEach(o => { if (o.type === 'group' && o._objects) { vApply(o._objects, k, val); o.dirty = true; return; } if (k === 'stroke' && val && !o.strokeWidth) o.set('strokeWidth', 1); o.set(k, val); o.dirty = true; }); }
function vSelectBy(k, h) {
  const out = ED.c.getObjects().filter(o => { let hit = false; vWalk([o], x => { if (vHex(x[k]) === h && (k === 'fill' || x.strokeWidth)) hit = true; }); return hit && o.selectable && o.visible !== false; });
  ED.c.discardActiveObject(); if (out.length) ED.c.setActiveObject(out.length > 1 ? new fabric.ActiveSelection(out, { canvas: ED.c }) : out[0]); ED.c.requestRenderAll(); renderProps(); toast(`${out.length} objek dipilih`);
}
function vAlign(k) {
  const c = ED.c, a = c.getActiveObject(); if (!a) return; const objs = a.type === 'activeSelection' ? a.getObjects() : [a]; const page = objs.length < 2;
  let R; if (page) R = { l: 0, t: 0, r: ED.v.w, b: ED.v.h }; else { const bs = objs.map(o => o.getBoundingRect(true, true)); R = { l: Math.min(...bs.map(x => x.left)), t: Math.min(...bs.map(x => x.top)), r: Math.max(...bs.map(x => x.left + x.width)), b: Math.max(...bs.map(x => x.top + x.height)) }; }
  if (a.type === 'activeSelection') c.discardActiveObject();
  const L = objs.map(o => ({ o, b: o.getBoundingRect(true, true) }));
  if (k === 'dh' || k === 'dv') { const H = k === 'dh'; L.sort((p, q) => H ? p.b.left - q.b.left : p.b.top - q.b.top); const tot = L.reduce((t, x) => t + (H ? x.b.width : x.b.height), 0), gap = ((H ? R.r - R.l : R.b - R.t) - tot) / Math.max(1, L.length - 1); let pos = H ? R.l : R.t; L.forEach(x => { if (H) x.o.left += pos - x.b.left; else x.o.top += pos - x.b.top; pos += (H ? x.b.width : x.b.height) + gap; x.o.setCoords(); }); }
  else L.forEach(({ o, b }) => { if (k === 'l') o.left += R.l - b.left; if (k === 'r') o.left += R.r - (b.left + b.width); if (k === 'ch') o.left += (R.l + R.r) / 2 - (b.left + b.width / 2); if (k === 't') o.top += R.t - b.top; if (k === 'b') o.top += R.b - (b.top + b.height); if (k === 'cv') o.top += (R.t + R.b) / 2 - (b.top + b.height / 2); o.setCoords(); });
  if (objs.length > 1) c.setActiveObject(new fabric.ActiveSelection(objs, { canvas: c }));
  c.requestRenderAll(); commit(); renderProps(); if (page) toast('Diratakan terhadap halaman');
}
function vGroup() { const a = ED.c.getActiveObject(); if (!a || a.type !== 'activeSelection') { toast('Pilih 2 objek atau lebih'); return; } const g = a.toGroup(); g.nm = 'Group'; ED.c.requestRenderAll(); commit(); renderProps(); }
function vUngroup() { const a = ED.c.getActiveObject(); if (!a || a.type !== 'group') { toast('Pilih sebuah group'); return; } a.toActiveSelection(); ED.c.requestRenderAll(); commit(); renderProps(); }
function vecClick(e) {
  const c = ED.c, t = e.target;
  const f = t.closest('[data-vf]'); if (f) { const v = f.dataset.c === 'none' ? null : f.dataset.c; vApply(c.getActiveObjects(), f.dataset.vf, v); c.requestRenderAll(); commit(); renderProps(); return true; }
  const al = t.closest('[data-val]'); if (al) { vAlign(al.dataset.val); return true; }
  const va = t.closest('[data-va]'); if (va) { const k = va.dataset.va, o = c.getActiveObjects()[0];
    if (k === 'group') vGroup(); if (k === 'ungroup') vUngroup();
    if (k === 'samefill') { const h = o && vHex(o.fill); h ? vSelectBy('fill', h) : toast('Objek ini tanpa isi'); }
    if (k === 'samestroke') { const h = o && vHex(o.stroke); h ? vSelectBy('stroke', h) : toast('Objek ini tanpa garis'); }
    return true; }
  const dc = t.closest('[data-dc]'); if (dc && dc.dataset.dc === 'sel') { vSelectAny(dc.dataset.h); return true; }
  return false;
}
function vSelectAny(h) {
  const out = ED.c.getObjects().filter(o => { let hit = false; vWalk([o], x => { if (vHex(x.fill) === h || (vHex(x.stroke) === h && x.strokeWidth)) hit = true; }); return hit && o.selectable && o.visible !== false; });
  setTool('select'); ED.c.discardActiveObject(); if (out.length) ED.c.setActiveObject(out.length > 1 ? new fabric.ActiveSelection(out, { canvas: ED.c }) : out[0]); ED.c.requestRenderAll(); renderProps(); toast(`${out.length} objek berwarna ${h}`);
}
function vecInput(e) {
  const c = ED.c, t = e.target, fin = e.type === 'change';
  if (t.dataset.vfin) { if (fin) { vApply(c.getActiveObjects(), t.dataset.vfin, t.value); c.requestRenderAll(); commit(); renderProps(); } return true; }
  if (t.dataset.vp) { const v = parseFloat(t.value); if (isNaN(v)) return true; vApply(c.getActiveObjects(), t.dataset.vp, v); c.requestRenderAll(); if (fin) commit(); return true; }
  if (t.dataset.vt) { const k = t.dataset.vt; if (k === 'ratio') { LS.set('vk-ratio', t.checked); return true; } if (!fin) return true;
    const a = c.getActiveObject(), v = parseFloat(t.value); if (!a || isNaN(v)) return true; const b = a.getBoundingRect(true, true), pt = v / MMF;
    if (k === 'x') a.left += pt - b.left; if (k === 'y') a.top += pt - b.top;
    if (k === 'w' || k === 'h') { const lock = LS.get('vk-ratio', true), fct = k === 'w' ? pt / b.width : pt / b.height; if (!isFinite(fct) || fct <= 0) return true; if (k === 'w' || lock) a.scaleX *= fct; if (k === 'h' || lock) a.scaleY *= fct; const nb = a.getBoundingRect(true, true); a.left += b.left - nb.left; a.top += b.top - nb.top; }
    a.setCoords(); c.requestRenderAll(); commit(); renderProps(); return true; }
  if (t.dataset.dc === 're') { if (fin) docRecolor(t.dataset.h, t.value.toLowerCase(), !!($('#rcAll') || {}).checked); return true; }
  if (t.id === 'rcAll') { LS.set('vk-rcall', t.checked); return true; }
  return false;
}
function docColors() {
  const m = new Map(); vWalk(ED.c.getObjects(), o => { if (o.type === 'group' || o.ghost) return; [['fill', o.fill], ['stroke', o.stroke]].forEach(([k, v]) => { const h = vHex(v); if (!h || (k === 'stroke' && !o.strokeWidth)) return; const e = m.get(h) || { hex: h, fill: 0, stroke: 0 }; e[k]++; m.set(h, e); }); });
  return [...m.values()].sort((a, b) => (b.fill + b.stroke) - (a.fill + a.stroke));
}
function docColorsHTML() {
  const cols = docColors();
  return `<h4>Warna dokumen (${cols.length})</h4><p class="hint">▣ memilih semua objek berwarna itu. "Ganti" mengubah warna itu sekaligus, cocok untuk membuat varian warna seragam.</p><label class="chk"><input type="checkbox" id="rcAll" ${LS.get('vk-rcall', false) ? 'checked' : ''}> Berlaku di semua halaman projek</label>` +
    (cols.length ? cols.map(c => `<div class="doccol"><i style="background:${c.hex}"></i><b>${c.hex}</b><small>${c.fill ? c.fill + ' isi' : ''}${c.fill && c.stroke ? ' · ' : ''}${c.stroke ? c.stroke + ' garis' : ''}</small><button class="btn" data-dc="sel" data-h="${c.hex}">▣</button><label class="btn">Ganti<input type="color" data-dc="re" data-h="${c.hex}" value="${c.hex}" hidden></label></div>`).join('') : '<p class="hint">Belum ada objek berwarna di halaman ini.</p>');
}
function recolorJSON(objs, from, to) { let n = 0; (objs || []).forEach(o => { if (vHex(o.fill) === from) { o.fill = to; n++; } if (vHex(o.stroke) === from) { o.stroke = to; n++; } if (o.objects) n += recolorJSON(o.objects, from, to); }); return n; }
async function docRecolor(from, to, all) {
  const c = ED.c; vWalk(c.getObjects(), x => { if (vHex(x.fill) === from) x.set('fill', to); if (vHex(x.stroke) === from) x.set('stroke', to); x.dirty = true; }); c.requestRenderAll(); commit();
  let pages = 0;
  if (all && STATE.proj) { await saveEdit(); for (const pg of await getPages(STATE.proj)) { if (pg.id === ED.pg.id) continue; const v = curV(pg); if (!v.edit || !v.edit.objects) continue; if (recolorJSON(v.edit.objects, from, to)) { pages++; await savePage(pg); await refreshThumb(pg); } } }
  toast(`Warna ${from} → ${to}${pages ? ` (juga di ${pages} halaman lain)` : ''}`); renderProps();
}
let VCLIP = null;
function vecKey(e) {
  const c = ED.c, k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, a = c.getActiveObject();
  if (ctrl && k === 'g') { e.shiftKey ? vUngroup() : vGroup(); return true; }
  if (ctrl && k === 'a') { c.discardActiveObject(); const objs = c.getObjects().filter(o => o.selectable && !o.ghost && o.visible !== false); if (objs.length) c.setActiveObject(objs.length > 1 ? new fabric.ActiveSelection(objs, { canvas: c }) : objs[0]); c.requestRenderAll(); renderProps(); return true; }
  if (ctrl && k === 'c' && a) { Promise.all(c.getActiveObjects().map(o => new Promise(r => o.clone(x => r(x), PROPS)))).then(l => { VCLIP = l; toast(`${l.length} objek disalin`); }); return true; }
  if (ctrl && k === 'v' && VCLIP) { Promise.all(VCLIP.map(o => new Promise(r => o.clone(x => r(x), PROPS)))).then(l => { c.discardActiveObject(); ED.loading = true; l.forEach(o => { o.set({ left: o.left + 10, top: o.top + 10 }); c.add(o); o.setCoords(); }); ED.loading = false; commit(); c.setActiveObject(l.length > 1 ? new fabric.ActiveSelection(l, { canvas: c }) : l[0]); c.requestRenderAll(); }); return true; }
  if (!ctrl && a && k.startsWith('arrow')) { const st = e.shiftKey ? 10 : 1; a.set({ left: a.left + (k === 'arrowleft' ? -st : k === 'arrowright' ? st : 0), top: a.top + (k === 'arrowup' ? -st : k === 'arrowdown' ? st : 0) }); a.setCoords(); c.requestRenderAll(); commit(); return true; }
  if (ctrl && (k === ']' || e.code === 'BracketRight') && a) { c.getActiveObjects().forEach(o => e.shiftKey ? c.bringToFront(o) : c.bringForward(o)); commit(); return true; }
  if (ctrl && (k === '[' || e.code === 'BracketLeft') && a) { c.getActiveObjects().forEach(o => e.shiftKey ? c.sendToBack(o) : c.sendBackwards(o)); commit(); return true; }
  if (k === 'escape') { c.discardActiveObject(); c.requestRenderAll(); return true; }
  return false;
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
  $('#projShare').onclick = () => sharePdf(STATE.proj);
  $('#projMore').onclick = projMoreMenu;
  $('#addPageBtn').onclick = addPageFlow;
  $('#edBack').onclick = () => go('#p-' + STATE.proj.id);
  $('#edTitle').onclick = async () => { const pg = ED.pg; const n = await ask('Nama halaman', pg.name); if (n) { pg.name = n; await savePage(pg); setEdTitle(); STATE.proj.dirty = true; saveProj(STATE.proj); } };
  $('#edVersion').onchange = async e => { const vi = +e.target.value; await saveEdit(); ED.pg.active = vi; await savePage(ED.pg); ED.thumbDirty = true; await loadVersion(); };
  $('#edPrev').onclick = () => navPage(-1); $('#edNext').onclick = () => navPage(1);
  $('#edShare').onclick = shareCurrentPage;
  $('#edUndo').onclick = undo; $('#edRedo').onclick = redo; $('#edMore').onclick = edMoreMenu;
  $('#tools').onclick = e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); };
  $('#props').addEventListener('input', propsInput); $('#props').addEventListener('change', propsInput); $('#props').addEventListener('click', propsClick);
  bindStage(); GD.bind();
  document.addEventListener('keydown', e => {
    if ($('#editor').hidden || !ED.c || e.target.closest('input,textarea,select')) return;
    const a = ED.c.getActiveObject(); if (a && a.isEditing) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) spacePan(true); return; }
    if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); navPage(e.key === 'PageUp' ? -1 : 1); return; }
    if (ED.isVec ? vecKey(e) : PX.key(e)) { e.preventDefault(); return; }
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
/* versi baru di server? muat ulang sekali supaya tidak memakai kode lama dari cache */
async function checkFresh() {
  try {
    const t = await (await fetch('./?fresh=' + Date.now(), { cache: 'no-store' })).text();
    const m = t.match(/app\.js\?v=([\w.]+)/); if (!m || m[1] === APP_VERSION) return;
    let done = null; try { done = sessionStorage.getItem('anzo-reload'); } catch (e) {}
    if (done === m[1]) return; try { sessionStorage.setItem('anzo-reload', m[1]); } catch (e) {}
    if (ED.saveT) await saveEdit();
    toast('Versi baru ' + m[1] + ' tersedia, memuat ulang…'); setTimeout(() => location.reload(), 800);
  } catch (e) {}
}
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
  setTimeout(checkFresh, 1500);
  setTimeout(() => { needPdfJs().catch(() => {}); needPdfLib().catch(() => {}); }, 4000);
  if (BR) { setTimeout(apkIncoming, 300); setTimeout(window.__gdAuth, 800); }
})();
})();
