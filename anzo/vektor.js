/* ANZO Vektor — editor vektor dasar ala Adobe Illustrator untuk file PDF.
   PDF → (pdf.js SVG + lapisan teks) → objek fabric → edit → SVG → PDF vektor (svg2pdf + jsPDF). */
'use strict';
(() => {
const VERSION = '1.0';
const PASS_HASH = 'f98204ba6963009734f0398a80f8e44f9d3ef74ebb9c49e5d4f000bd1c102d29';
const BR = window.AnzoApp || null;
const APK = !!BR || /[?&]apk=1\b/.test(location.search) || /AnzoStudioApp/.test(navigator.userAgent);
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
let ss = null; try { ss = sessionStorage.getItem('anzo-unlock'); } catch (e) {}
if (!APK && LS.get('anzo-unlock') !== PASS_HASH && ss !== PASS_HASH) { location.replace('./'); return; }

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const MM = 25.4 / 72; // pt → mm
const PROPS = ['nm', 'locked', 'ghost'];
const FONTS = [['Arimo, Arial, Helvetica, sans-serif', 'Arial'], ["'Arial Narrow', 'Roboto Condensed', Arimo, sans-serif", 'Arial Narrow'], ["'Myriad Pro', 'PT Sans', Arimo, sans-serif", 'Myriad Pro'], ["'Times New Roman', Tinos, serif", 'Times New Roman'], ['Montserrat', 'Montserrat'], ['Poppins', 'Poppins'], ['Oswald', 'Oswald'], ['Bebas Neue', 'Bebas Neue'], ['Roboto', 'Roboto'], ['Archivo', 'Archivo']];
const SW = ['#000000', '#ffffff', '#2b2d31', '#9a9da3', '#d71920', '#f39200', '#ffd400', '#ffff00', '#14975a', '#1f6fd1', '#6b93e0', '#1f3a68', '#2f3360', '#7b3fb3'];

/* ---------- UI kecil ---------- */
let toastT; function toast(m, ms = 2800) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }
function busy(m) { $('#busy').hidden = !m; if (m) $('#busyMsg').textContent = m; }
let SHEET = null;
function openSheet(build) { return new Promise(res => { const sh = $('#sheet'), c = sh.firstElementChild; c.innerHTML = ''; let done = false; const close = v => { if (done) return; done = true; sh.hidden = true; c.innerHTML = ''; SHEET = null; res(v); }; SHEET = close; build(c, close); sh.hidden = false; sh.onclick = e => { if (e.target === sh) close(null); }; }); }
function ask(title, value = '', { ok = 'OK', type = 'text', hint = '' } = {}) { return openSheet((c, close) => { c.innerHTML = `<h3>${esc(title)}</h3>${hint ? `<p>${esc(hint)}</p>` : ''}<form class="f"><input type="${type}" step="any"><div class="acts"><button type="button" class="btn" data-x>Batal</button><button class="btn pri">${esc(ok)}</button></div></form>`; const i = c.querySelector('input'); i.value = value; setTimeout(() => { i.focus(); try { i.select(); } catch (e) {} }, 60); c.querySelector('[data-x]').onclick = () => close(null); c.querySelector('form').onsubmit = e => { e.preventDefault(); close(i.value.trim() || null); }; }); }
function menu(title, items) { return openSheet((c, close) => { c.innerHTML = `<h3>${esc(title)}</h3>`; items.filter(Boolean).forEach(it => { const b = document.createElement('button'); b.className = 'menu-item' + (it.danger ? ' danger' : ''); b.innerHTML = esc(it.label) + (it.sub ? `<small>${esc(it.sub)}</small>` : ''); b.onclick = () => { close(it.value ?? true); if (it.fn) setTimeout(it.fn, 30); }; c.append(b); }); const x = document.createElement('button'); x.className = 'btn'; x.textContent = 'Tutup'; x.onclick = () => close(null); c.append(x); }); }
function confirmBox(title, msg, ok = 'Lanjut', danger = false) { return openSheet((c, close) => { c.innerHTML = `<h3>${esc(title)}</h3><p>${esc(msg)}</p><div class="acts"><button class="btn" data-x>Batal</button><button class="btn ${danger ? 'danger' : 'pri'}" data-ok>${esc(ok)}</button></div>`; c.querySelector('[data-x]').onclick = () => close(false); c.querySelector('[data-ok]').onclick = () => close(true); }); }

/* ---------- warna ---------- */
const isCol = v => typeof v === 'string' && v && v !== 'none' && v !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(v);
function hex(v) { if (!isCol(v)) return null; try { return '#' + new fabric.Color(v).toHex().toLowerCase(); } catch (e) { return null; } }

/* ---------- dokumen ---------- */
const DOC = { name: 'Dokumen', fileName: 'dokumen.pdf', pages: [], cur: 0, handle: null, apkUri: null, savedOnce: false };
let C = null, LOADING = false, UNDO = [], REDO = [], LOADED = null;
const PW = () => DOC.pages[DOC.cur].w, PH = () => DOC.pages[DOC.cur].h;

/* ---------- konversi PDF → objek ---------- */
pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
function fontFor(name) {
  name = String(name || '').replace(/^[A-Z]{6}\+/, ''); const n = name.toLowerCase();
  const bold = /bold|black|heavy|semibold|demi/.test(n), italic = /italic|oblique/.test(n);
  let fam = FONTS[0][0], narrow = false;
  if (/narrow|condensed|cond\b|compressed/.test(n)) { narrow = true; }
  else if (/myriad|segoe|ptsans|pt sans|calibri|frutiger/.test(n)) fam = FONTS[2][0];
  else if (/times|georgia|garamond|minion|serif/.test(n) && !/sans/.test(n)) fam = FONTS[3][0];
  return { fam, bold, italic, narrow, name };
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
    let fo = fontFor(''); try { const f = page.commonObjs.get(it.fontName); fo = fontFor(f && f.name); } catch (e) {}
    let fill = '#000000', bd = 1e9; for (const sp of spans) { const d = Math.hypot(sp.x - px, sp.y - py); if (d < bd) { bd = d; fill = sp.fill; } } if (bd > size * 2) fill = '#000000';
    mctx.font = `${fo.italic ? 'italic ' : ''}${fo.bold ? 700 : 400} ${size}px ${fo.fam}`;
    const nat = mctx.measureText(str).width, target = it.width; let cs = 0, scaleX = 1;
    if (fo.narrow) scaleX = clamp(target / (nat || 1), 0.5, 1.2);
    else if (str.length > 1) { cs = (target - nat) / (str.length - 1) / size * 1000; if (!isFinite(cs) || Math.abs(cs) > 1500) cs = 0; }
    const r = ang * Math.PI / 180, off = 0.908 * size;
    texts.push(new fabric.IText(str, { left: px + Math.sin(r) * off, top: py - Math.cos(r) * off, originX: 'left', originY: 'top', fontSize: size, angle: ang, fill, fontFamily: fo.fam, fontWeight: fo.bold ? 700 : 400, fontStyle: fo.italic ? 'italic' : 'normal', charSpacing: cs, scaleX, lineHeight: 1, nm: 'Teks' }));
  }
  svg.querySelectorAll('text').forEach(t => t.remove());
  const str = new XMLSerializer().serializeToString(svg); host.remove();
  const objs = await new Promise(res => fabric.loadSVGFromString(str, o => res((o || []).filter(Boolean))));
  objs.forEach(o => { o.nm = o.type === 'image' ? 'Gambar' : o.type === 'path' ? 'Path' : o.type;
    if (o.type !== 'image' && !isCol(o.fill) && !(o.fill && typeof o.fill === 'object') && !(isCol(o.stroke) && o.strokeWidth)) { o.ghost = true; o.nm = 'Bentuk tak terlihat'; } });
  return { w: vp.width, h: vp.height, objects: objs.concat(texts) };
}
async function openPdfBytes(bytes, fileName, src = {}) {
  busy('Membaca PDF…');
  try {
    const pdf = await pdfjsLib.getDocument({ data: bytes, isOffscreenCanvasSupported: false, fontExtraProperties: true }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      busy(`Membongkar halaman ${i} dari ${pdf.numPages} jadi objek vektor…`);
      const r = await pageToObjects(await pdf.getPage(i));
      const sc = new fabric.StaticCanvas(null, { width: r.w, height: r.h }); r.objects.forEach(o => sc.add(o));
      pages.push({ w: r.w, h: r.h, json: sc.toJSON(PROPS), name: `Halaman ${i}` }); sc.dispose();
    }
    pdf.destroy();
    LOADED = null;
    Object.assign(DOC, { name: fileName.replace(/\.pdf$/i, ''), fileName: /\.pdf$/i.test(fileName) ? fileName : fileName + '.pdf', pages, cur: 0, handle: src.handle || null, apkUri: src.apkUri || null, savedOnce: false });
    UNDO = []; REDO = [];
    await showPage(0); busy(); toast(`${pages.length} halaman dibuka. Objek siap diedit.`);
    autosave();
  } catch (e) { busy(); console.error(e); toast('Gagal membuka PDF: ' + e.message, 6000); }
}

/* ---------- kanvas ---------- */
function initCanvas() {
  C = new fabric.Canvas('vkCanvas', { preserveObjectStacking: true, stopContextMenu: true, fireRightClick: false, uniformScaling: false, uniScaleKey: 'shiftKey', selectionColor: 'rgba(31,111,209,.10)', selectionBorderColor: '#1f6fd1', selectionLineWidth: 1, targetFindTolerance: 4, perPixelTargetFind: true });
  Object.assign(fabric.Object.prototype, { transparentCorners: false, cornerColor: '#ffffff', cornerStrokeColor: '#1f6fd1', borderColor: '#1f6fd1', cornerStyle: 'rect', cornerSize: 9, touchCornerSize: 34, padding: 0, borderScaleFactor: 1, strokeUniform: false });
  C.on('before:render', () => { if (!DOC.pages.length) return; const ctx = C.contextContainer, v = C.viewportTransform; ctx.save(); ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 12 / v[0]; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, PW(), PH()); ctx.restore(); });
  C.on('after:render', () => { if (!DOC.pages.length) return; const ctx = C.contextContainer, v = C.viewportTransform; ctx.save(); ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1 / v[0]; ctx.strokeRect(0, 0, PW(), PH()); ctx.restore(); });
  ['object:added', 'object:removed', 'object:modified'].forEach(ev => C.on(ev, e => { if (!LOADING && !(e.target && e.target.isDraft)) snap(); }));
  C.on('text:editing:exited', () => snap());
  C.on('path:created', e => { e.path.set({ nm: 'Pensil', fill: null }); snap(); });
  ['selection:created', 'selection:updated', 'selection:cleared'].forEach(ev => C.on(ev, () => { DIRECT = null; renderProps(); }));
  C.on('object:moving', renderPropsSoon); C.on('object:scaling', renderPropsSoon); C.on('object:rotating', renderPropsSoon);
  C.on('mouse:down', onDown); C.on('mouse:move', onMove); C.on('mouse:up', onUp); C.on('mouse:dblclick', onDbl);
  C.on('mouse:wheel', o => { const e = o.e; if (e.ctrlKey || e.metaKey || !e.shiftKey) { let z = C.getZoom() * Math.pow(0.999, e.deltaY); z = clamp(z, 0.05, 40); C.zoomToPoint({ x: e.offsetX, y: e.offsetY }, z); } else C.relativePan(new fabric.Point(-e.deltaY, 0)); e.preventDefault(); e.stopPropagation(); });
  const st = $('#stage'); new ResizeObserver(() => { C.setDimensions({ width: st.clientWidth, height: st.clientHeight }); C.requestRenderAll(); }).observe(st);
  C.setDimensions({ width: st.clientWidth, height: st.clientHeight });
  bindPinch(st);
}
function fit() { if (!DOC.pages.length) return; const st = $('#stage'), W = st.clientWidth, H = st.clientHeight; const z = Math.min(W / PW(), H / PH()) * 0.92; C.setViewportTransform([z, 0, 0, z, (W - PW() * z) / 2, (H - PH() * z) / 2]); C.requestRenderAll(); }
function lockApply(o) { const l = !!o.locked || !!o.ghost; o.selectable = !l; o.evented = !l; if (o._objects) o._objects.forEach(x => x.objectCaching = false); }
async function loadJSON(json) {
  LOADING = true; C.discardActiveObject(); C.clear(); C.backgroundColor = null;
  await new Promise(res => C.loadFromJSON(json, res));
  C.getObjects().forEach(lockApply);
  C.backgroundColor = null; LOADING = false; C.requestRenderAll();
}
function curJSON() { return C.toJSON(PROPS); }
function storePage() { if (LOADED != null && DOC.pages[LOADED]) DOC.pages[LOADED].json = curJSON(); }
async function showPage(i) {
  if (i !== LOADED) storePage();
  DOC.cur = i; $('#vkEmpty').hidden = true; await loadJSON(DOC.pages[i].json); LOADED = i;
  UNDO = [JSON.stringify(DOC.pages[i].json)]; REDO = []; updUndo(); renderPageSel(); fit(); setTool('select'); renderProps();
  $('#vkTitle').textContent = DOC.name;
}
function renderPageSel() { const s = $('#vkPage'); s.innerHTML = DOC.pages.map((p, i) => `<option value="${i}">${i + 1}. ${esc(p.name)}</option>`).join(''); s.value = String(DOC.cur); }

/* ---------- undo ---------- */
let snapT;
function snap() { clearTimeout(snapT); snapT = setTimeout(() => { const s = JSON.stringify(curJSON()); if (s === UNDO[UNDO.length - 1]) return; UNDO.push(s); if (UNDO.length > 60) UNDO.shift(); REDO = []; updUndo(); autosave(); renderPropsSoon(); }, 120); }
function updUndo() { $('#vkUndo').disabled = UNDO.length < 2; $('#vkRedo').disabled = !REDO.length; }
async function undo() { if (UNDO.length < 2) return; REDO.push(UNDO.pop()); await loadJSON(JSON.parse(UNDO[UNDO.length - 1])); updUndo(); renderProps(); autosave(); }
async function redo() { if (!REDO.length) return; const s = REDO.pop(); UNDO.push(s); await loadJSON(JSON.parse(s)); updUndo(); renderProps(); autosave(); }

/* ---------- simpan otomatis (lanjutkan nanti) ---------- */
let idb = null;
function openIDB() { return new Promise(res => { try { const r = indexedDB.open('anzo-vektor', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } }); }
const kv = { get: k => new Promise(res => { if (!idb) return res(null); const r = idb.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }), set: (k, v) => new Promise(res => { if (!idb) return res(); const t = idb.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = res; }) };
let autoT; function autosave() { clearTimeout(autoT); autoT = setTimeout(() => { if (!DOC.pages.length) return; storePage(); kv.set('last', { name: DOC.name, fileName: DOC.fileName, pages: DOC.pages, cur: DOC.cur, apkUri: DOC.apkUri, savedOnce: DOC.savedOnce, t: Date.now() }); if (DOC.handle) kv.set('lastHandle', DOC.handle).catch(() => {}); }, 900); }

/* ---------- alat ---------- */
let TOOL = 'select', DRAFT = null, PEN = null, PAN = null, SPACE = false, DIRECT = null, PINCH = null;
const STYLE = { fill: '#ffffff', stroke: '#000000', sw: 1, cur: 'fill', font: FONTS[0][0], size: 14 };
function setTool(t) {
  if (t === 'place') { $('#vkFilePlace').click(); return; }
  if (PEN && t !== 'pen') finishPen(false);
  TOOL = t; $$('#tools button').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  const draw = ['text', 'rect', 'ellipse', 'line', 'pen', 'eyedrop', 'hand'].includes(t);
  C.isDrawingMode = t === 'pencil';
  if (t === 'pencil') { const b = new fabric.PencilBrush(C); b.color = STYLE.stroke || '#000'; b.width = Math.max(0.5, STYLE.sw || 1); b.decimate = 1.5; C.freeDrawingBrush = b; }
  C.selection = !draw && t !== 'pencil'; C.skipTargetFind = draw && t !== 'eyedrop';
  C.defaultCursor = C.hoverCursor = t === 'hand' ? 'grab' : t === 'eyedrop' ? 'copy' : draw ? 'crosshair' : 'default';
  if (t === 'select' || t === 'direct') C.hoverCursor = 'move';
  renderProps();
}
const xy = e => { const t = e.touches && e.touches[0] || e.changedTouches && e.changedTouches[0] || e; return { x: t.clientX, y: t.clientY }; };
function baseStyle() { return { fill: isCol(STYLE.fill) ? STYLE.fill : null, stroke: isCol(STYLE.stroke) ? STYLE.stroke : null, strokeWidth: isCol(STYLE.stroke) ? STYLE.sw : 0, strokeUniform: true, objectCaching: false }; }
function onDown(o) {
  if (PINCH) return; const e = o.e, p = C.getPointer(e);
  if (TOOL === 'hand' || SPACE) { PAN = xy(e); C.setCursor('grabbing'); return; }
  if (TOOL === 'direct') { const t = o.subTargets && o.subTargets[0]; if (t) { DIRECT = { obj: t, group: o.target }; renderProps(); C.requestRenderAll(); } return; }
  if (TOOL === 'eyedrop') { eyedrop(o.target && (o.subTargets && o.subTargets[0] || o.target)); return; }
  if (TOOL === 'text') { const t = new fabric.IText('Teks', { left: p.x, top: p.y, fontFamily: STYLE.font, fontSize: STYLE.size, fill: isCol(STYLE.fill) && STYLE.fill !== '#ffffff' ? STYLE.fill : '#000000', nm: 'Teks', lineHeight: 1.1 }); C.add(t); setTool('select'); C.setActiveObject(t); t.enterEditing(); t.selectAll(); return; }
  if (TOOL === 'pen') { if (!PEN) PEN = { pts: [] }; const q = e.shiftKey && PEN.pts.length ? snap45(PEN.pts[PEN.pts.length - 1], p) : p; if (PEN.pts.length > 2 && Math.hypot(q.x - PEN.pts[0].x, q.y - PEN.pts[0].y) < 8 / C.getZoom()) { finishPen(true); return; } PEN.pts.push({ x: q.x, y: q.y }); drawPen(p); renderProps(); return; }
  if (['rect', 'ellipse', 'line'].includes(TOOL)) {
    const s = baseStyle(); let ob;
    if (TOOL === 'rect') ob = new fabric.Rect({ left: p.x, top: p.y, width: 1, height: 1, ...s, nm: 'Persegi' });
    else if (TOOL === 'ellipse') ob = new fabric.Ellipse({ left: p.x, top: p.y, rx: .5, ry: .5, ...s, nm: 'Elips' });
    else ob = new fabric.Line([p.x, p.y, p.x, p.y], { stroke: STYLE.stroke || '#000', strokeWidth: STYLE.sw || 1, strokeUniform: true, nm: 'Garis', objectCaching: false });
    ob.isDraft = true; ob.selectable = false; DRAFT = { x: p.x, y: p.y, ob }; C.add(ob);
  }
}
function snap45(a, p) { const ang = Math.atan2(p.y - a.y, p.x - a.x), d = Math.hypot(p.x - a.x, p.y - a.y), r = Math.round(ang / (Math.PI / 4)) * Math.PI / 4; return { x: a.x + d * Math.cos(r), y: a.y + d * Math.sin(r) }; }
function onMove(o) {
  const e = o.e;
  if (PAN && !PINCH) { const q = xy(e); C.relativePan(new fabric.Point(q.x - PAN.x, q.y - PAN.y)); PAN = q; return; }
  if (PEN) { drawPen(C.getPointer(e)); return; }
  if (!DRAFT) return; const p = C.getPointer(e), d = DRAFT;
  let w = p.x - d.x, h = p.y - d.y; if (e.shiftKey && TOOL !== 'line') { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
  if (TOOL === 'line') { const q = e.shiftKey ? snap45(d, p) : p; d.ob.set({ x2: q.x, y2: q.y }); }
  else if (TOOL === 'rect') d.ob.set({ left: Math.min(d.x, d.x + w), top: Math.min(d.y, d.y + h), width: Math.abs(w), height: Math.abs(h) });
  else d.ob.set({ left: Math.min(d.x, d.x + w), top: Math.min(d.y, d.y + h), rx: Math.abs(w) / 2, ry: Math.abs(h) / 2 });
  d.ob.setCoords(); C.requestRenderAll();
}
function onUp() {
  if (PAN) { PAN = null; C.setCursor(SPACE || TOOL === 'hand' ? 'grab' : 'default'); return; }
  if (!DRAFT) return; const ob = DRAFT.ob; DRAFT = null; const b = ob.getBoundingRect(true, true);
  if (Math.max(b.width, b.height) < 2) { LOADING = true; C.remove(ob); LOADING = false; return; }
  delete ob.isDraft; ob.selectable = true; ob.objectCaching = true; ob.setCoords(); snap(); setTool('select'); C.setActiveObject(ob); C.requestRenderAll();
}
function onDbl(o) {
  if (TOOL === 'pen' && PEN) { finishPen(false); return; }
  const t = o.target; if (t && t.type === 'group' && TOOL === 'select') { const s = o.subTargets && o.subTargets[0]; if (s) { DIRECT = { obj: s, group: t }; renderProps(); toast('Seleksi langsung di dalam group (ubah warna/garis di panel)'); } }
}
function drawPen(cur) {
  const ctx = C.contextTop; C.clearContext(ctx); if (!PEN || !PEN.pts.length) return; const v = C.viewportTransform; ctx.save(); ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]);
  ctx.strokeStyle = '#1f6fd1'; ctx.lineWidth = 1.5 / v[0]; ctx.beginPath(); PEN.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); if (cur) ctx.lineTo(cur.x, cur.y); ctx.stroke();
  ctx.fillStyle = '#fff'; PEN.pts.forEach(p => { ctx.fillRect(p.x - 3 / v[0], p.y - 3 / v[0], 6 / v[0], 6 / v[0]); ctx.strokeRect(p.x - 3 / v[0], p.y - 3 / v[0], 6 / v[0], 6 / v[0]); }); ctx.restore();
}
function finishPen(close) {
  const pts = PEN ? PEN.pts : []; PEN = null; C.clearContext(C.contextTop);
  if (pts.length < 2) { renderProps(); return; }
  const s = baseStyle(); const ob = close ? new fabric.Polygon(pts, { ...s, nm: 'Pena' }) : new fabric.Polyline(pts, { ...s, fill: null, nm: 'Pena' });
  if (!close && !s.stroke) ob.set({ stroke: '#000', strokeWidth: 1 });
  C.add(ob); setTool('select'); C.setActiveObject(ob); C.requestRenderAll();
}
function eyedrop(t) {
  if (!t) return; const sel = C.getActiveObjects();
  const f = t.fill, s = t.stroke, w = t.strokeWidth;
  if (sel.length) { sel.forEach(o => applyStyle(o, { fill: f, stroke: s, strokeWidth: w })); C.requestRenderAll(); snap(); toast('Gaya isi & garis disalin'); }
  else { STYLE.fill = hex(f) || 'none'; STYLE.stroke = hex(s) || 'none'; STYLE.sw = w || 1; toast('Gaya diambil sebagai default'); }
  renderProps();
}
function applyStyle(o, st) { if (o._objects && o.type === 'group') { o._objects.forEach(x => applyStyle(x, st)); o.dirty = true; return; } o.set(st); o.dirty = true; }

/* ---------- pinch / spasi ---------- */
function bindPinch(st) {
  const two = e => { const [a, b] = e.touches; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; };
  st.addEventListener('touchstart', e => { if (e.touches.length !== 2) return; e.preventDefault(); e.stopPropagation(); if (C.isDrawingMode) { C.isDrawingMode = false; C.clearContext(C.contextTop); } if (DRAFT) { LOADING = true; C.remove(DRAFT.ob); LOADING = false; DRAFT = null; } const t = two(e); PINCH = { d: t.d, z: C.getZoom(), x: t.x, y: t.y }; }, { capture: true, passive: false });
  st.addEventListener('touchmove', e => { if (!PINCH || e.touches.length !== 2) return; e.preventDefault(); e.stopPropagation(); const t = two(e), r = C.upperCanvasEl.getBoundingClientRect(); C.zoomToPoint(new fabric.Point(t.x - r.left, t.y - r.top), clamp(PINCH.z * t.d / PINCH.d, 0.05, 40)); C.relativePan(new fabric.Point(t.x - PINCH.x, t.y - PINCH.y)); PINCH.x = t.x; PINCH.y = t.y; }, { capture: true, passive: false });
  const end = e => { if (PINCH && e.touches.length < 2) { PINCH = null; if (TOOL === 'pencil') C.isDrawingMode = true; } };
  st.addEventListener('touchend', end, { capture: true }); st.addEventListener('touchcancel', end, { capture: true });
}
function spacePan(on) { if (SPACE === on || !C) return; SPACE = on; if (on) { SPACE_STATE = { sel: C.selection, skip: C.skipTargetFind, draw: C.isDrawingMode }; C.selection = false; C.skipTargetFind = true; C.isDrawingMode = false; C.setCursor('grab'); C.defaultCursor = 'grab'; } else { Object.assign(C, { selection: SPACE_STATE.sel, skipTargetFind: SPACE_STATE.skip, isDrawingMode: SPACE_STATE.draw }); setTool(TOOL); } }
let SPACE_STATE = null;

/* ---------- operasi objek ---------- */
const sel = () => C.getActiveObjects();
function each(fn) { const s = sel(); s.forEach(fn); C.requestRenderAll(); snap(); renderProps(); }
async function cloneAll(objs) { return Promise.all(objs.map(o => new Promise(r => o.clone(c => r(c), PROPS)))); }
let CLIP = null;
async function copy() { const s = sel(); if (!s.length) return; CLIP = await cloneAll(s); toast(`${s.length} objek disalin`); }
async function paste(inPlace) {
  if (!CLIP) return; const cl = await cloneAll(CLIP); C.discardActiveObject();
  LOADING = true; cl.forEach(o => { if (!inPlace) o.set({ left: o.left + 10, top: o.top + 10 }); C.add(o); o.setCoords(); }); LOADING = false;
  C.setActiveObject(cl.length > 1 ? new fabric.ActiveSelection(cl, { canvas: C }) : cl[0]); C.requestRenderAll(); snap();
}
async function duplicate() { await copy(); await paste(false); }
function del() { const s = sel(); if (!s.length) return; C.discardActiveObject(); LOADING = true; s.forEach(o => C.remove(o)); LOADING = false; C.requestRenderAll(); snap(); }
function group() { const a = C.getActiveObject(); if (!a || a.type !== 'activeSelection') { toast('Pilih 2 objek atau lebih untuk di-group'); return; } const g = a.toGroup(); g.nm = 'Group'; C.requestRenderAll(); snap(); renderProps(); }
function ungroup() { const a = C.getActiveObject(); if (!a || a.type !== 'group') { toast('Pilih sebuah group'); return; } a.toActiveSelection(); C.requestRenderAll(); snap(); renderProps(); }
function arrange(k) { const s = sel(); if (!s.length) return; if (k === 'front') s.forEach(o => C.bringToFront(o)); if (k === 'back') s.slice().reverse().forEach(o => C.sendToBack(o)); if (k === 'fwd') s.forEach(o => C.bringForward(o)); if (k === 'bwd') s.forEach(o => C.sendBackwards(o)); C.requestRenderAll(); snap(); }
function lockSel() { const s = sel(); s.forEach(o => { o.locked = true; lockApply(o); }); C.discardActiveObject(); C.requestRenderAll(); snap(); toast(`${s.length} objek dikunci (Ctrl+Alt+2 untuk buka semua)`); }
function unlockAll() { C.getObjects().forEach(o => { o.locked = false; lockApply(o); }); C.requestRenderAll(); snap(); toast('Semua kunci dibuka'); }
function hideSel() { const s = sel(); s.forEach(o => o.visible = false); C.discardActiveObject(); C.requestRenderAll(); snap(); toast(`${s.length} objek disembunyikan (Ctrl+Alt+3 untuk tampilkan)`); }
function showAll() { C.getObjects().forEach(o => o.visible = true); C.requestRenderAll(); snap(); }
function selAll() { C.discardActiveObject(); const objs = C.getObjects().filter(o => o.selectable && !o.ghost && o.visible !== false); if (!objs.length) return; C.setActiveObject(objs.length > 1 ? new fabric.ActiveSelection(objs, { canvas: C }) : objs[0]); C.requestRenderAll(); }
function nudge(dx, dy) { const a = C.getActiveObject(); if (!a) return; a.set({ left: a.left + dx, top: a.top + dy }); a.setCoords(); C.requestRenderAll(); snap(); renderPropsSoon(); }
function align(k) {
  const a = C.getActiveObject(); if (!a) return; const objs = a.type === 'activeSelection' ? a.getObjects() : [a];
  const toPage = objs.length < 2; let R;
  if (toPage) R = { l: 0, t: 0, r: PW(), b: PH() }; else { const bs = objs.map(o => o.getBoundingRect(true, true)); R = { l: Math.min(...bs.map(b => b.left)), t: Math.min(...bs.map(b => b.top)), r: Math.max(...bs.map(b => b.left + b.width)), b: Math.max(...bs.map(b => b.top + b.height)) }; }
  if (a.type === 'activeSelection') { C.discardActiveObject(); }
  const list = objs.map(o => ({ o, b: o.getBoundingRect(true, true) }));
  if (k === 'dh' || k === 'dv') { const H = k === 'dh'; list.sort((p, q) => H ? p.b.left - q.b.left : p.b.top - q.b.top); const tot = list.reduce((s, x) => s + (H ? x.b.width : x.b.height), 0); const gap = ((H ? R.r - R.l : R.b - R.t) - tot) / Math.max(1, list.length - 1); let pos = H ? R.l : R.t; list.forEach(x => { if (H) x.o.left += pos - x.b.left; else x.o.top += pos - x.b.top; pos += (H ? x.b.width : x.b.height) + gap; x.o.setCoords(); }); }
  else list.forEach(({ o, b }) => { if (k === 'l') o.left += R.l - b.left; if (k === 'r') o.left += R.r - (b.left + b.width); if (k === 'ch') o.left += (R.l + R.r) / 2 - (b.left + b.width / 2); if (k === 't') o.top += R.t - b.top; if (k === 'b') o.top += R.b - (b.top + b.height); if (k === 'cv') o.top += (R.t + R.b) / 2 - (b.top + b.height / 2); o.setCoords(); });
  if (objs.length > 1) C.setActiveObject(new fabric.ActiveSelection(objs, { canvas: C }));
  C.requestRenderAll(); snap(); renderProps(); if (toPage) toast('Diratakan terhadap halaman');
}
function walk(objs, fn) { objs.forEach(o => { fn(o); if (o._objects && o.type === 'group') walk(o._objects, fn); }); }
function docColors() {
  const m = new Map();
  walk(C.getObjects(), o => { if (o.type === 'group') return; [['fill', o.fill], ['stroke', o.stroke]].forEach(([k, v]) => { const h = hex(v); if (!h || (k === 'stroke' && !o.strokeWidth)) return; const e = m.get(h) || { hex: h, fill: 0, stroke: 0 }; e[k]++; m.set(h, e); }); });
  return [...m.values()].sort((a, b) => (b.fill + b.stroke) - (a.fill + a.stroke));
}
function selectByColor(h) {
  const out = []; C.getObjects().forEach(o => { let hit = false; walk([o], x => { if (hex(x.fill) === h || (hex(x.stroke) === h && x.strokeWidth)) hit = true; }); if (hit && o.selectable && o.visible !== false) out.push(o); });
  C.discardActiveObject(); if (out.length) C.setActiveObject(out.length > 1 ? new fabric.ActiveSelection(out, { canvas: C }) : out[0]); C.requestRenderAll(); toast(`${out.length} objek berwarna ${h}`); renderProps();
}
async function recolor(from, to, allPages) {
  const fn = objs => walk(objs, x => { if (hex(x.fill) === from) x.set('fill', to); if (hex(x.stroke) === from) x.set('stroke', to); x.dirty = true; });
  fn(C.getObjects()); C.requestRenderAll(); snap();
  if (allPages) { storePage(); for (let i = 0; i < DOC.pages.length; i++) { if (i === DOC.cur) continue; const sc = new fabric.StaticCanvas(null, { width: 10, height: 10 }); await new Promise(r => sc.loadFromJSON(DOC.pages[i].json, r)); fn(sc.getObjects()); DOC.pages[i].json = sc.toJSON(PROPS); sc.dispose(); } }
  toast(`Warna ${from} diganti ${to}${allPages ? ' di semua halaman' : ''}`); renderProps(); autosave();
}

/* ---------- panel properti ---------- */
let propT; function renderPropsSoon() { clearTimeout(propT); propT = setTimeout(renderProps, 60); }
const mm = v => Math.round(v * MM * 100) / 100;
function swatches(attr) { return `<div class="sw">${SW.map(c => `<button data-sw="${attr}" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}<button data-sw="${attr}" data-c="none" class="none" aria-label="Tanpa warna"></button><input type="color" data-swin="${attr}" aria-label="Warna lain"></div>`; }
function fsBox(f, s) { return `<div class="fsbox"><div class="fs"><button class="f ${STYLE.cur === 'fill' ? 'cur' : ''} ${isCol(f) ? '' : 'none'}" data-cur="fill" style="background:${isCol(f) ? f : ''}" title="Isi"></button><button class="s ${STYLE.cur === 'stroke' ? 'cur' : ''} ${isCol(s) ? '' : 'none'}" data-cur="stroke" style="border-color:${isCol(s) ? s : '#6b6e74'};border-width:6px" title="Garis"></button></div><div><b>${STYLE.cur === 'fill' ? 'Isi' : 'Garis'}</b> <span class="hint">${esc(hex(STYLE.cur === 'fill' ? f : s) || 'tanpa warna')}</span><br><button class="btn" data-a="swap" title="Tukar isi & garis (Shift+X)">⇄ Tukar</button> <button class="btn" data-a="defcol" title="Default (D)">Default</button></div></div>`; }
function renderProps() {
  const P = $('#props'); if (!C || !DOC.pages.length) { P.innerHTML = ''; return; }
  if (TOOL === 'colors') return renderColors(P);
  if (TOOL === 'layers') return renderLayers(P);
  const a = C.getActiveObject(), s = sel(); let h = '';
  const tgt = DIRECT ? DIRECT.obj : a;
  if (PEN) h += `<h4>Pena</h4><p class="hint">${PEN.pts.length} titik. Klik titik pertama untuk menutup bentuk, klik dua kali atau Enter untuk selesai. Shift = lurus 45°.</p><div class="row"><button class="btn pri" data-a="penDone">Selesai</button><button class="btn" data-a="penClose">Tutup bentuk</button><button class="btn" data-a="penCancel">Batal</button></div><hr>`;
  if (!tgt) {
    h += `<h4>${{ select: 'Seleksi (V)', direct: 'Seleksi Langsung (A)', hand: 'Tangan (H)', text: 'Teks (T)', rect: 'Persegi (M)', ellipse: 'Elips (L)', line: 'Garis (\\)', pen: 'Pena (P)', pencil: 'Pensil (N)', eyedrop: 'Pipet (I)' }[TOOL] || ''}</h4>`;
    h += `<p class="hint">${{ select: 'Klik objek untuk memilih, tarik untuk seleksi kotak, Shift+klik untuk menambah. Klik dua kali group untuk memilih isinya.', direct: 'Klik bagian di dalam group untuk mengubah warnanya tanpa membongkar group.', hand: 'Seret untuk menggeser. Di mana saja: tahan Spasi + seret.', text: 'Klik di halaman lalu ketik.', rect: 'Seret untuk menggambar. Shift = persegi sama sisi.', ellipse: 'Seret untuk menggambar. Shift = lingkaran.', line: 'Seret. Shift = lurus 45°.', pen: 'Klik titik demi titik.', pencil: 'Gambar bebas dengan warna & tebal garis.', eyedrop: 'Klik objek: gaya isi & garisnya disalin ke objek terpilih.' }[TOOL] || ''}</p>`;
    h += `<h4>Warna default</h4>${fsBox(STYLE.fill, STYLE.stroke)}${swatches('def')}<div class="row"><span class="lbl">Tebal garis</span><input type="number" data-def="sw" min="0" step="0.25" value="${STYLE.sw}"> pt</div>`;
    if (TOOL === 'text') h += `<div class="row"><span class="lbl">Huruf</span><select data-def="font">${FONTS.map(([v, l]) => `<option value="${esc(v)}" ${v === STYLE.font ? 'selected' : ''}>${l}</option>`).join('')}</select></div><div class="row"><span class="lbl">Ukuran</span><input type="number" data-def="size" value="${STYLE.size}" min="1"> pt</div>`;
    P.innerHTML = h; return;
  }
  const isText = /text/.test(tgt.type), isGroup = tgt.type === 'group', multi = !DIRECT && s.length > 1;
  h += `<h4>${DIRECT ? 'Bagian group: ' : ''}${multi ? s.length + ' objek' : esc(tgt.nm || tgt.type)}</h4>`;
  if (!DIRECT) { const b = a.getBoundingRect(true, true); h += `<div class="grid2"><label>X <input type="number" data-tf="x" step="0.1" value="${mm(b.left)}"></label><label>Y <input type="number" data-tf="y" step="0.1" value="${mm(b.top)}"></label><label>L <input type="number" data-tf="w" step="0.1" value="${mm(b.width)}"></label><label>T <input type="number" data-tf="h" step="0.1" value="${mm(b.height)}"></label><label>Putar <input type="number" data-tf="angle" step="1" value="${Math.round(a.angle || 0)}"></label><label><input type="checkbox" data-tf="lock" ${LS.get('vk-ratio', true) ? 'checked' : ''}> Rasio tetap</label></div><p class="hint">Satuan mm.</p><hr>`; }
  const f = isGroup ? (tgt._objects.find(o => isCol(o.fill)) || {}).fill : tgt.fill, st = isGroup ? (tgt._objects.find(o => isCol(o.stroke)) || {}).stroke : tgt.stroke;
  h += fsBox(f, st) + swatches('obj');
  if (!isText || true) h += `<div class="row"><span class="lbl">Tebal garis</span><input type="number" data-p="strokeWidth" min="0" step="0.25" value="${Math.round((tgt.strokeWidth || 0) * 100) / 100}"> pt</div>`;
  h += `<div class="row"><span class="lbl">Garis</span><button class="btn ${tgt.strokeDashArray ? 'on' : ''}" data-a="dash">Putus-putus</button><select data-p="strokeLineCap"><option value="butt">Ujung datar</option><option value="round" ${tgt.strokeLineCap === 'round' ? 'selected' : ''}>Ujung bulat</option><option value="square" ${tgt.strokeLineCap === 'square' ? 'selected' : ''}>Ujung kotak</option></select><select data-p="strokeLineJoin"><option value="miter">Sudut runcing</option><option value="round" ${tgt.strokeLineJoin === 'round' ? 'selected' : ''}>Sudut bulat</option><option value="bevel" ${tgt.strokeLineJoin === 'bevel' ? 'selected' : ''}>Sudut potong</option></select></div>`;
  h += `<div class="row"><span class="lbl">Opasitas</span><input type="range" data-p="opacity" min="0" max="100" value="${Math.round((tgt.opacity ?? 1) * 100)}"><span>${Math.round((tgt.opacity ?? 1) * 100)}%</span></div>`;
  if (isText && !multi) {
    const curF = FONTS.find(([v]) => v === tgt.fontFamily) ? tgt.fontFamily : '';
    h += `<hr><h4>Teks</h4><textarea data-p="text" rows="2">${esc(tgt.text)}</textarea><div class="row"><span class="lbl">Huruf</span><select data-p="fontFamily">${curF ? '' : `<option value="${esc(tgt.fontFamily)}">${esc(String(tgt.fontFamily).split(',')[0].replace(/'/g, ''))}</option>`}${FONTS.map(([v, l]) => `<option value="${esc(v)}" ${v === tgt.fontFamily ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="row"><span class="lbl">Ukuran</span><input type="number" data-p="fontSize" min="1" step="0.5" value="${Math.round(tgt.fontSize * 10) / 10}"> pt <span class="lbl" style="min-width:auto">Tracking</span><input type="number" data-p="charSpacing" step="10" value="${Math.round(tgt.charSpacing || 0)}"></div>
      <div class="row icons"><button class="btn ${tgt.fontWeight >= 600 || tgt.fontWeight === 'bold' ? 'on' : ''}" data-a="bold"><b>B</b></button><button class="btn ${tgt.fontStyle === 'italic' ? 'on' : ''}" data-a="italic"><i>I</i></button><button class="btn ${tgt.underline ? 'on' : ''}" data-a="underline"><u>U</u></button><button class="btn" data-a="tl">⯇</button><button class="btn" data-a="tc">≡</button><button class="btn" data-a="tr">⯈</button></div>`;
  }
  if (!DIRECT) {
    h += `<hr><h4>Ratakan${multi ? '' : ' (ke halaman)'}</h4><div class="row icons"><button class="btn" data-al="l" title="Rata kiri">⇤</button><button class="btn" data-al="ch" title="Tengah horizontal">↔</button><button class="btn" data-al="r" title="Rata kanan">⇥</button><button class="btn" data-al="t" title="Rata atas">⤒</button><button class="btn" data-al="cv" title="Tengah vertikal">↕</button><button class="btn" data-al="b" title="Rata bawah">⤓</button>${s.length > 2 ? '<button class="btn" data-al="dh" title="Jarak horizontal sama">⋯</button><button class="btn" data-al="dv" title="Jarak vertikal sama">⋮</button>' : ''}</div>`;
    h += `<div class="row"><button class="btn" data-a="front">Paling depan</button><button class="btn" data-a="fwd">Maju</button><button class="btn" data-a="bwd">Mundur</button><button class="btn" data-a="back">Paling belakang</button></div>`;
    h += `<div class="row">${multi ? '<button class="btn" data-a="group">Group (Ctrl+G)</button>' : ''}${isGroup ? '<button class="btn" data-a="ungroup">Ungroup (Ctrl+Shift+G)</button>' : ''}<button class="btn" data-a="dup">Duplikat</button><button class="btn" data-a="flipH">Balik ⇋</button><button class="btn" data-a="flipV">Balik ⇵</button></div>`;
    h += `<div class="row"><button class="btn" data-a="samefill">Pilih isi sama</button><button class="btn" data-a="samestroke">Pilih garis sama</button><button class="btn" data-a="lock">Kunci</button><button class="btn" data-a="hide">Sembunyi</button><button class="btn danger" data-a="del">Hapus</button></div>`;
  } else h += `<div class="row"><button class="btn" data-a="exitDirect">Selesai</button></div>`;
  P.innerHTML = h;
}
function renderColors(P) {
  const cols = docColors();
  P.innerHTML = `<h4>Warna dokumen (${cols.length})</h4><p class="hint">Ketuk ▣ untuk memilih semua objek berwarna itu. "Ganti" mengubah warna itu di seluruh halaman, cocok untuk varian warna seragam.</p><label class="chk"><input type="checkbox" id="rcAll" ${LS.get('vk-rcall', false) ? 'checked' : ''}> Berlaku di semua halaman</label>` +
    cols.map(c => `<div class="doccol"><i style="background:${c.hex}"></i><b>${c.hex}</b><small>${c.fill ? c.fill + ' isi' : ''}${c.fill && c.stroke ? ' · ' : ''}${c.stroke ? c.stroke + ' garis' : ''}</small><button class="btn" data-dc="sel" data-h="${c.hex}">▣</button><label class="btn">Ganti<input type="color" data-dc="re" data-h="${c.hex}" value="${c.hex}" hidden></label></div>`).join('');
}
function renderLayers(P) {
  const objs = C.getObjects().filter(o => !o.ghost).slice().reverse(), act = sel();
  const show = objs.slice(0, 300);
  P.innerHTML = `<h4>Objek (${objs.length})</h4><div class="row"><button class="btn" data-a="selall">Pilih semua</button><button class="btn" data-a="unlockall">Buka semua kunci</button><button class="btn" data-a="showall">Tampilkan semua</button></div>` +
    show.map(o => { const i = C.getObjects().indexOf(o), col = hex(o.fill) || hex(o.stroke) || '#888'; return `<div class="vk-layer${act.includes(o) ? ' sel' : ''}"><i style="background:${col}"></i><b data-ly="sel" data-i="${i}">${esc(o.nm || o.type)}${/text/.test(o.type) ? ': ' + esc(String(o.text).slice(0, 20)) : ''}</b><button class="icon" data-ly="vis" data-i="${i}">${o.visible === false ? '🚫' : '👁'}</button><button class="icon" data-ly="lock" data-i="${i}">${o.locked ? '🔒' : '🔓'}</button></div>`; }).join('') + (objs.length > 300 ? `<p class="hint">Menampilkan 300 objek teratas.</p>` : '');
}
function setTransform(k, v) {
  const a = C.getActiveObject(); if (!a || isNaN(v)) return; const b = a.getBoundingRect(true, true), pt = v / MM;
  if (k === 'x') a.left += pt - b.left; if (k === 'y') a.top += pt - b.top;
  if (k === 'w' || k === 'h') { const lock = LS.get('vk-ratio', true), f = k === 'w' ? pt / b.width : pt / b.height; if (!isFinite(f) || f <= 0) return; if (k === 'w' || lock) a.scaleX *= f; if (k === 'h' || lock) a.scaleY *= f; const nb = a.getBoundingRect(true, true); a.left += b.left - nb.left; a.top += b.top - nb.top; }
  if (k === 'angle') a.rotate(v);
  a.setCoords(); C.requestRenderAll(); snap();
}
function setColor(attr, c) {
  const val = c === 'none' ? null : c;
  if (attr === 'def') { if (STYLE.cur === 'fill') STYLE.fill = c; else STYLE.stroke = c; if (C.isDrawingMode && C.freeDrawingBrush && val) C.freeDrawingBrush.color = val; renderProps(); return; }
  const tg = DIRECT ? [DIRECT.obj] : sel(); const key = STYLE.cur;
  tg.forEach(o => { if (key === 'stroke' && val && !o.strokeWidth) applyStyle(o, { strokeWidth: 1 }); applyStyle(o, { [key]: val }); });
  if (DIRECT) DIRECT.group.dirty = true; C.requestRenderAll(); snap(); renderProps();
}
async function propsClick(e) {
  const t = e.target;
  const cur = t.closest('[data-cur]'); if (cur) { STYLE.cur = cur.dataset.cur; renderProps(); return; }
  const sw = t.closest('[data-sw]'); if (sw) { setColor(sw.dataset.sw, sw.dataset.c); return; }
  const al = t.closest('[data-al]'); if (al) { align(al.dataset.al); return; }
  const dc = t.closest('[data-dc="sel"]'); if (dc) { selectByColor(dc.dataset.h); return; }
  const ly = t.closest('[data-ly]'); if (ly) { const o = C.getObjects()[+ly.dataset.i]; if (!o) return; const k = ly.dataset.ly;
    if (k === 'sel') { if (o.locked || o.visible === false) { toast('Objek terkunci/tersembunyi'); return; } C.setActiveObject(o); }
    if (k === 'vis') o.visible = o.visible === false; if (k === 'lock') { o.locked = !o.locked; lockApply(o); if (o.locked) C.discardActiveObject(); }
    C.requestRenderAll(); if (k !== 'sel') snap(); renderProps(); return; }
  const b = t.closest('[data-a]'); if (!b) return; const a = b.dataset.a, tg = DIRECT ? [DIRECT.obj] : sel();
  const upd = fn => { tg.forEach(fn); if (DIRECT) DIRECT.group.dirty = true; C.requestRenderAll(); snap(); renderProps(); };
  switch (a) {
    case 'swap': if (!tg.length) { [STYLE.fill, STYLE.stroke] = [STYLE.stroke, STYLE.fill]; renderProps(); } else upd(o => { const f = o.fill, s = o.stroke; o.set({ fill: s || null, stroke: f || null }); if (f && !o.strokeWidth) o.set('strokeWidth', 1); }); break;
    case 'defcol': if (!tg.length) { STYLE.fill = '#ffffff'; STYLE.stroke = '#000000'; renderProps(); } else upd(o => o.set({ fill: '#ffffff', stroke: '#000000', strokeWidth: o.strokeWidth || 1 })); break;
    case 'dash': upd(o => o.set('strokeDashArray', o.strokeDashArray ? null : [Math.max(2, (o.strokeWidth || 1) * 3), Math.max(1.5, (o.strokeWidth || 1) * 2)])); break;
    case 'bold': upd(o => o.set('fontWeight', (o.fontWeight >= 600 || o.fontWeight === 'bold') ? 400 : 700)); break;
    case 'italic': upd(o => o.set('fontStyle', o.fontStyle === 'italic' ? 'normal' : 'italic')); break;
    case 'underline': upd(o => o.set('underline', !o.underline)); break;
    case 'tl': upd(o => o.set('textAlign', 'left')); break; case 'tc': upd(o => o.set('textAlign', 'center')); break; case 'tr': upd(o => o.set('textAlign', 'right')); break;
    case 'front': arrange('front'); break; case 'back': arrange('back'); break; case 'fwd': arrange('fwd'); break; case 'bwd': arrange('bwd'); break;
    case 'group': group(); break; case 'ungroup': ungroup(); break; case 'dup': duplicate(); break;
    case 'flipH': each(o => o.set('flipX', !o.flipX)); break; case 'flipV': each(o => o.set('flipY', !o.flipY)); break;
    case 'samefill': { const h = hex(tg[0] && tg[0].fill); if (h) selectByColor(h); else toast('Objek ini tanpa isi'); break; }
    case 'samestroke': { const h = hex(tg[0] && tg[0].stroke); if (h) selectByColor(h); else toast('Objek ini tanpa garis'); break; }
    case 'lock': lockSel(); break; case 'hide': hideSel(); break; case 'del': del(); break;
    case 'selall': selAll(); break; case 'unlockall': unlockAll(); break; case 'showall': showAll(); break;
    case 'exitDirect': DIRECT = null; renderProps(); break;
    case 'penDone': finishPen(false); break; case 'penClose': finishPen(true); break; case 'penCancel': PEN = null; C.clearContext(C.contextTop); renderProps(); break;
  }
}
function propsInput(e) {
  const t = e.target, fin = e.type === 'change';
  if (t.dataset.swin) { if (fin) setColor(t.dataset.swin, t.value); return; }
  if (t.id === 'rcAll') { LS.set('vk-rcall', t.checked); return; }
  if (t.dataset.dc === 're') { if (fin) recolor(t.dataset.h, t.value.toLowerCase(), LS.get('vk-rcall', false)); return; }
  if (t.dataset.def) { const k = t.dataset.def; if (k === 'sw') STYLE.sw = +t.value; if (k === 'font') STYLE.font = t.value; if (k === 'size') STYLE.size = +t.value; if (C.isDrawingMode && C.freeDrawingBrush) C.freeDrawingBrush.width = Math.max(.5, STYLE.sw); return; }
  if (t.dataset.tf) { if (t.dataset.tf === 'lock') { LS.set('vk-ratio', t.checked); return; } if (fin) { setTransform(t.dataset.tf, parseFloat(t.value)); renderProps(); } return; }
  const k = t.dataset.p; if (!k) return; const tg = DIRECT ? [DIRECT.obj] : sel(); if (!tg.length) return;
  let v = t.value; if (['strokeWidth', 'fontSize', 'charSpacing'].includes(k)) v = parseFloat(v); if (k === 'opacity') { v = +v / 100; const s = t.nextElementSibling; if (s) s.textContent = Math.round(v * 100) + '%'; }
  if (k === 'fontFamily' && fin) { document.fonts.load(`700 20px ${v}`).catch(() => {}).then(() => { tg.forEach(o => o.set('fontFamily', v)); C.requestRenderAll(); snap(); }); return; }
  if (k === 'strokeWidth' && isNaN(v)) return;
  tg.forEach(o => applyStyle(o, { [k]: v })); if (DIRECT) DIRECT.group.dirty = true; C.requestRenderAll(); if (fin) snap();
}

/* ---------- simpan ke PDF vektor ---------- */
async function pageSVG(pg, json) {
  const sc = new fabric.StaticCanvas(null, { width: pg.w, height: pg.h, enableRetinaScaling: false });
  await new Promise(r => sc.loadFromJSON(json, r));
  sc.getObjects().forEach(o => { if (o.visible === false) sc.remove(o); });
  const svg = sc.toSVG({ width: pg.w, height: pg.h, viewBox: { x: 0, y: 0, width: pg.w, height: pg.h } }); sc.dispose(); return svg;
}
async function buildPdf() {
  storePage(); const { jsPDF } = window.jspdf; let doc = null;
  for (let i = 0; i < DOC.pages.length; i++) {
    busy(`Menyusun PDF halaman ${i + 1} dari ${DOC.pages.length}…`);
    const pg = DOC.pages[i]; const o = pg.w > pg.h ? 'l' : 'p';
    if (!doc) doc = new jsPDF({ orientation: o, unit: 'pt', format: [pg.w, pg.h], compress: true }); else doc.addPage([pg.w, pg.h], o);
    const el = new DOMParser().parseFromString(await pageSVG(pg, pg.json), 'image/svg+xml').documentElement;
    await doc.svg(el, { x: 0, y: 0, width: pg.w, height: pg.h });
  }
  doc.setProperties({ title: DOC.name, creator: 'ANZO Vektor ' + VERSION });
  return new Blob([doc.output('arraybuffer')], { type: 'application/pdf' });
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
const waits = {}; let rq = 0; window.__anzoPick = (id, info) => { const w = waits[id]; delete waits[id]; if (w) w(info || null); };
const apkPick = (mode, name, mime) => new Promise(res => { const id = 'v' + (++rq); waits[id] = res; mode === 'save' ? BR.pickSave(id, name, mime) : BR.pickOpen(id, mime); });
function b64(blob) { return new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1] || ''); f.readAsDataURL(blob); }); }
async function apkWrite(tok, blob) { let r = BR.begin(tok); if (r !== 'ok') return r; for (let o = 0; o < blob.size; o += 786432) { r = BR.chunk(tok, await b64(blob.slice(o, o + 786432))); if (r !== 'ok') { BR.end(tok); return r; } } return BR.end(tok); }
async function save(asNew) {
  if (!DOC.pages.length) return;
  if (!asNew && !DOC.savedOnce && (DOC.handle || DOC.apkUri)) {
    const r = await menu('Simpan', [
      { label: 'Simpan sebagai file baru (disarankan)', sub: 'File asli dari Illustrator tetap utuh', value: 'new' },
      { label: 'Timpa file PDF asli', sub: 'Font diganti Helvetica/Arial standar; struktur Illustrator tidak dibawa', value: 'over', danger: true }]);
    if (!r) return; if (r === 'new') asNew = true;
  }
  let target = null;
  try {
    if (BR) { let tok = !asNew && DOC.apkUri ? BR.tokenFor(DOC.apkUri) : ''; if (!tok) { const info = await apkPick('save', asNew ? DOC.name + ' (edit).pdf' : DOC.fileName, 'application/pdf'); if (!info) return; tok = info.token; DOC.apkUri = info.uri; DOC.fileName = info.name || DOC.fileName; } target = { apk: tok }; }
    else if (!asNew && DOC.handle && DOC.handle.createWritable) { let p = await DOC.handle.queryPermission({ mode: 'readwrite' }); if (p !== 'granted') p = await DOC.handle.requestPermission({ mode: 'readwrite' }); if (p === 'granted') target = { h: DOC.handle }; }
    if (!target && !BR && window.showSaveFilePicker) { try { const h = await showSaveFilePicker({ suggestedName: asNew ? DOC.name + ' (edit).pdf' : DOC.fileName, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); target = { h, isNew: true }; } catch (e) { if (e.name === 'AbortError') return; } }
  } catch (e) { toast('Izin file ditolak: ' + e.message); return; }
  let blob; try { blob = await buildPdf(); } catch (e) { busy(); console.error(e); toast('Gagal menyusun PDF: ' + e.message, 6000); return; }
  try {
    busy('Menyimpan…');
    if (target && target.apk) { const r = await apkWrite(target.apk, blob); if (r !== 'ok') throw new Error(r); }
    else if (target && target.h) { const w = await target.h.createWritable(); await w.write(blob); await w.close(); if (target.isNew) { DOC.handle = target.h; DOC.fileName = target.h.name; } }
    else download(blob, asNew ? DOC.name + ' (edit).pdf' : DOC.fileName);
    DOC.savedOnce = true; busy(); toast(`PDF tersimpan · ${(blob.size / 1024 / 1024).toFixed(2)} MB`, 3500); autosave();
  } catch (e) { busy(); toast('Gagal menyimpan: ' + e.message, 6000); }
}
async function exportPNG() {
  storePage(); const pg = DOC.pages[DOC.cur]; const sc = new fabric.StaticCanvas(null, { width: pg.w, height: pg.h, backgroundColor: '#fff', enableRetinaScaling: false });
  await new Promise(r => sc.loadFromJSON(pg.json, r)); sc.backgroundColor = '#fff'; sc.renderAll();
  const el = sc.toCanvasElement(4); const blob = await new Promise(r => el.toBlob(r, 'image/png')); sc.dispose();
  const name = `${DOC.name} - ${pg.name}.png`;
  if (BR) { const info = await apkPick('save', name, 'image/png'); if (!info) return; await apkWrite(info.token, blob); toast('PNG tersimpan'); } else download(blob, name);
}

/* ---------- buka file ---------- */
async function openFlow() {
  try {
    if (BR) { const info = await apkPick('open', '', 'application/pdf'); if (!info) return; busy('Membaca file…'); const r = await fetch('__anzo/f/' + info.token, { cache: 'no-store' }); const u8 = new Uint8Array(await r.arrayBuffer()); await openPdfBytes(u8, info.name || 'dokumen.pdf', { apkUri: info.uri }); }
    else if (window.showOpenFilePicker) { let hs; try { hs = await showOpenFilePicker({ types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); } catch (e) { return; } const f = await hs[0].getFile(); await openPdfBytes(new Uint8Array(await f.arrayBuffer()), f.name, { handle: hs[0] }); }
    else $('#vkFilePdf').click();
  } catch (e) { busy(); toast('Gagal membuka: ' + e.message, 5000); }
}
async function placeFile(f) {
  try {
    let objs = [];
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
      busy('Membaca PDF…'); const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isOffscreenCanvasSupported: false, fontExtraProperties: true }).promise; let n = 1; busy();
      if (pdf.numPages > 1) { n = await menu('Pilih halaman PDF', Array.from({ length: Math.min(pdf.numPages, 60) }, (_, i) => ({ label: `Halaman ${i + 1}`, value: i + 1 }))); if (!n) return; }
      busy('Membongkar jadi vektor…'); objs = (await pageToObjects(await pdf.getPage(n))).objects; pdf.destroy();
    } else if (f.type === 'image/svg+xml' || /\.svg$/i.test(f.name)) { const txt = await f.text(); objs = await new Promise(r => fabric.loadSVGFromString(txt, o => r((o || []).filter(Boolean)))); }
    else { const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }); const img = await new Promise((res, rej) => fabric.Image.fromURL(url, (i, err) => err || !i ? rej(new Error('gambar')) : res(i))); img.nm = 'Gambar'; objs = [img]; }
    busy(); if (!objs.length) { toast('Tidak ada objek di file itu'); return; }
    const g = objs.length > 1 ? new fabric.Group(objs, { nm: f.name.replace(/\.[^.]+$/, '') }) : objs[0];
    const s = Math.min(1, PW() * 0.5 / g.width, PH() * 0.5 / g.height); g.set({ scaleX: s, scaleY: s, originX: 'center', originY: 'center', left: PW() / 2, top: PH() / 2 }); g.setCoords();
    C.add(g); setTool('select'); C.setActiveObject(g); C.requestRenderAll(); toast('Ditempatkan. Ungroup untuk mengedit bagian-bagiannya.');
  } catch (e) { busy(); toast('Gagal menempatkan: ' + e.message, 5000); }
}
async function newBlank() { LOADED = null; Object.assign(DOC, { name: 'Dokumen baru', fileName: 'Dokumen baru.pdf', pages: [{ w: 841.89, h: 595.276, json: { version: fabric.version, objects: [] }, name: 'Halaman 1' }], cur: 0, handle: null, apkUri: null, savedOnce: false }); await showPage(0); autosave(); }

/* ---------- menu file & halaman ---------- */
function moreMenu() {
  menu(DOC.name || 'ANZO Vektor', [
    { label: '💾 Simpan PDF', sub: DOC.fileName, fn: () => save(false) },
    { label: 'Simpan sebagai file baru…', fn: () => save(true) },
    { label: 'Ekspor halaman ini ke PNG', sub: 'Resolusi tinggi (4×), tanpa kompresi', fn: exportPNG },
    { label: '📂 Buka PDF lain', fn: openFlow },
    { label: '＋ Tambah halaman kosong', fn: async () => { storePage(); const p = DOC.pages[DOC.cur]; DOC.pages.push({ w: p.w, h: p.h, json: { version: fabric.version, objects: [] }, name: `Halaman ${DOC.pages.length + 1}` }); await showPage(DOC.pages.length - 1); autosave(); } },
    { label: 'Duplikat halaman ini', fn: async () => { storePage(); const p = DOC.pages[DOC.cur]; DOC.pages.splice(DOC.cur + 1, 0, { ...p, json: JSON.parse(JSON.stringify(p.json)), name: p.name + ' (salinan)' }); await showPage(DOC.cur + 1); autosave(); } },
    { label: 'Ganti nama halaman', fn: async () => { const n = await ask('Nama halaman', DOC.pages[DOC.cur].name); if (n) { DOC.pages[DOC.cur].name = n; renderPageSel(); autosave(); } } },
    DOC.pages.length > 1 && { label: 'Hapus halaman ini', danger: true, fn: async () => { if (!await confirmBox('Hapus halaman?', DOC.pages[DOC.cur].name, 'Hapus', true)) return; DOC.pages.splice(DOC.cur, 1); LOADED = null; DOC.cur = Math.min(DOC.cur, DOC.pages.length - 1); C.clear(); await showPage(DOC.cur); autosave(); } },
    { label: 'Pintasan keyboard', fn: () => openSheet((c, close) => { c.innerHTML = `<h3>Pintasan (seperti Illustrator)</h3><p>V Seleksi · A Seleksi langsung · H Tangan (atau tahan Spasi) · T Teks · M Persegi · L Elips · \\ Garis · P Pena · N Pensil · I Pipet<br>Ctrl+Z / Ctrl+Shift+Z undo/redo · Ctrl+C / V / F salin, tempel, tempel di depan · Ctrl+D duplikat · Delete hapus<br>Ctrl+G group · Ctrl+Shift+G ungroup · Ctrl+] / [ maju/mundur · Ctrl+Shift+] / [ paling depan/belakang<br>Ctrl+A pilih semua · Ctrl+2 kunci · Ctrl+Alt+2 buka kunci · Ctrl+3 sembunyi · Ctrl+Alt+3 tampilkan<br>Panah geser 1 pt (Shift 10 pt) · X tukar fokus isi/garis · Shift+X tukar warna · D warna default<br>Ctrl+0 pas layar · Ctrl+1 100% · Ctrl++ / Ctrl+- zoom · Ctrl+S simpan</p><div class="acts"><button class="btn pri">OK</button></div>`; c.querySelector('button').onclick = () => close(); }) },
    { label: `ANZO Vektor ${VERSION}`, sub: 'Kembali ke ANZO Studio', fn: () => { location.href = './'; } }
  ]);
}

/* ---------- keyboard ---------- */
function keys() {
  document.addEventListener('keydown', async e => {
    if (!C || !DOC.pages.length || SHEET) return; if (e.target.closest('input,textarea,select')) return;
    const a = C.getActiveObject(); if (a && a.isEditing) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) spacePan(true); return; }
    const go = fn => { e.preventDefault(); fn(); };
    if (ctrl) {
      if (k === 'z') return go(() => e.shiftKey ? redo() : undo()); if (k === 'y') return go(redo);
      if (k === 'c') return go(copy); if (k === 'v') return go(() => paste(false)); if (k === 'f') return go(() => paste(true)); if (k === 'x') return go(async () => { await copy(); del(); });
      if (k === 'd') return go(duplicate); if (k === 'g') return go(() => e.shiftKey ? ungroup() : group()); if (k === 'a') return go(selAll);
      if (k === ']' || e.code === 'BracketRight') return go(() => arrange(e.shiftKey ? 'front' : 'fwd')); if (k === '[' || e.code === 'BracketLeft') return go(() => arrange(e.shiftKey ? 'back' : 'bwd'));
      if (e.code === 'Digit2') return go(() => e.altKey ? unlockAll() : lockSel()); if (e.code === 'Digit3') return go(() => e.altKey ? showAll() : hideSel());
      if (k === '0') return go(fit); if (k === '1') return go(() => { const st = $('#stage'); C.zoomToPoint({ x: st.clientWidth / 2, y: st.clientHeight / 2 }, 1); });
      if (k === '=' || k === '+') return go(() => { const st = $('#stage'); C.zoomToPoint({ x: st.clientWidth / 2, y: st.clientHeight / 2 }, C.getZoom() * 1.25); });
      if (k === '-') return go(() => { const st = $('#stage'); C.zoomToPoint({ x: st.clientWidth / 2, y: st.clientHeight / 2 }, C.getZoom() * 0.8); });
      if (k === 's') return go(() => save(e.shiftKey));
      return;
    }
    if (k === 'delete' || k === 'backspace') return go(del);
    if (k === 'enter' && PEN) return go(() => finishPen(false)); if (k === 'escape') return go(() => { if (PEN) { PEN = null; C.clearContext(C.contextTop); renderProps(); } else { DIRECT = null; C.discardActiveObject(); C.requestRenderAll(); } });
    const step = e.shiftKey ? 10 : 1; if (k === 'arrowleft') return go(() => nudge(-step, 0)); if (k === 'arrowright') return go(() => nudge(step, 0)); if (k === 'arrowup') return go(() => nudge(0, -step)); if (k === 'arrowdown') return go(() => nudge(0, step));
    if (k === 'x' && e.shiftKey) return go(() => propsClick({ target: Object.assign(document.createElement('button'), { dataset: { a: 'swap' } }) }));
    if (k === 'x') return go(() => { STYLE.cur = STYLE.cur === 'fill' ? 'stroke' : 'fill'; renderProps(); });
    if (k === 'd') return go(() => propsClick({ target: Object.assign(document.createElement('button'), { dataset: { a: 'defcol' } }) }));
    const map = { v: 'select', a: 'direct', h: 'hand', t: 'text', m: 'rect', l: 'ellipse', '\\': 'line', p: 'pen', n: 'pencil', i: 'eyedrop' };
    if (map[k]) return go(() => setTool(map[k]));
  });
  document.addEventListener('keyup', e => { if (e.code === 'Space') spacePan(false); });
  window.addEventListener('blur', () => spacePan(false));
}

/* ---------- mulai ---------- */
(async function init() {
  initCanvas(); keys();
  idb = await openIDB();
  const last = await kv.get('last'); if (last && last.pages && last.pages.length) { const b = $('#vkResume'); b.hidden = false; b.textContent = `Lanjutkan: ${last.name}`; b.onclick = async () => { LOADED = null; Object.assign(DOC, last); DOC.handle = await kv.get('lastHandle').catch(() => null); await showPage(last.cur || 0); }; }
  $('#vkOpen').onclick = openFlow; $('#vkNew').onclick = newBlank;
  $('#vkFilePdf').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await openPdfBytes(new Uint8Array(await f.arrayBuffer()), f.name); };
  $('#vkFilePlace').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) placeFile(f); };
  $('#tools').onclick = e => { const b = e.target.closest('[data-tool]'); if (!b || !DOC.pages.length) return; setTool(b.dataset.tool); };
  $('#vkUndo').onclick = undo; $('#vkRedo').onclick = redo; $('#vkMore').onclick = moreMenu;
  $('#vkPage').onchange = e => showPage(+e.target.value);
  $('#vkTitle').onclick = async () => { const n = await ask('Nama dokumen', DOC.name); if (n) { DOC.name = n; $('#vkTitle').textContent = n; autosave(); } };
  $('.zoom').onclick = e => { const b = e.target.closest('[data-zoom]'); if (!b) return; if (b.dataset.zoom === 'fit') return fit(); const st = $('#stage'); C.zoomToPoint({ x: st.clientWidth / 2, y: st.clientHeight / 2 }, clamp(C.getZoom() * (b.dataset.zoom === 'in' ? 1.25 : 0.8), 0.05, 40)); };
  $('#props').addEventListener('click', propsClick); $('#props').addEventListener('input', propsInput); $('#props').addEventListener('change', propsInput);
  document.addEventListener('paste', async e => { if (!DOC.pages.length || e.target.closest('input,textarea')) return; const f = [...(e.clipboardData && e.clipboardData.files || [])].find(x => /^image\/|pdf|svg/.test(x.type)); if (f) { e.preventDefault(); placeFile(f); } });
  window.__apkBack = () => { if (SHEET) { SHEET(null); return 'handled'; } location.href = './'; return 'handled'; };
  window.VK = { DOC, get C() { return C; }, openPdfBytes, buildPdf, setTool, recolor, docColors, selectByColor };
})();
})();
