// Inti geometri Finger Skate: teks dari font, kantong teks di sepatu, potongan teks terpisah, dan file 3MF.
// Dipakai oleh halaman (browser) dan uji di Node.
export function makeCore(wasm, meta, bin) {
  const { Manifold, CrossSection, Mesh } = wasm;
  const meshCache = {};
  function rawMesh(key) {
    const e = meta.index[key];
    return {
      v: new Float32Array(bin, e.v, e.nv * 3),
      f: new Uint32Array(bin, e.f, e.nf * 3),
    };
  }
  function toManifold(key) {
    const r = rawMesh(key);
    const m = new Mesh({ numProp: 3, vertProperties: new Float32Array(r.v), triVerts: new Uint32Array(r.f) });
    m.merge();
    return new Manifold(m);
  }
  // Lubang dudukan frame di sol sepatu diperlebar sedikit (asli 10,00 x 13,36 mm untuk tonjolan frame 9,80 x 13,16 mm)
  // supaya frame tidak terlalu sesak saat ditempel: celah jadi 0,2 mm per sisi. Kedalaman lubang tidak diubah.
  const POCKET_GROW = 0.1;
  const pocketBox = (x0, x1) => Manifold.cube([x1 - x0 + 2 * POCKET_GROW, 13.36 + 2 * POCKET_GROW, 5.95]).translate([x0 - POCKET_GROW, -6.68 - POCKET_GROW, -1]);
  const shoe = toManifold("shoe").subtract(pocketBox(6.90, 16.90)).subtract(pocketBox(58.92, 68.92));

  // ---------- teks -> CrossSection (mm), berpusat di 0,0 ----------
  function flatten(path, tol = 0.02) {
    const polys = []; let cur = null, x0 = 0, y0 = 0;
    const push = (x, y) => cur.push([x, -y]);
    for (const c of path.commands) {
      if (c.type === "M") { if (cur && cur.length > 2) polys.push(cur); cur = []; push(c.x, c.y); x0 = c.x; y0 = c.y; }
      else if (c.type === "L") { push(c.x, c.y); x0 = c.x; y0 = c.y; }
      else if (c.type === "Q") {
        const n = Math.max(4, Math.ceil(Math.hypot(c.x - x0, c.y - y0) / (tol * 20)));
        for (let i = 1; i <= n; i++) { const t = i / n, a = (1 - t) ** 2, b = 2 * (1 - t) * t, d = t * t;
          push(a * x0 + b * c.x1 + d * c.x, a * y0 + b * c.y1 + d * c.y); }
        x0 = c.x; y0 = c.y;
      } else if (c.type === "C") {
        const n = Math.max(5, Math.ceil(Math.hypot(c.x - x0, c.y - y0) / (tol * 20)));
        for (let i = 1; i <= n; i++) { const t = i / n, a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, d = 3 * (1 - t) * t * t, e = t ** 3;
          push(a * x0 + b * c.x1 + d * c.x2 + e * c.x, a * y0 + b * c.y1 + d * c.y2 + e * c.y); }
        x0 = c.x; y0 = c.y;
      } else if (c.type === "Z") { if (cur && cur.length > 2) polys.push(cur); cur = null; }
    }
    if (cur && cur.length > 2) polys.push(cur);
    return polys;
  }
  // tinggi huruf mengikuti tinggi kapital font; lebar dibatasi W
  function textSection(font, str, W, H, spacing = 0.04) {
    const size = 100;
    const capH = (font.tables.os2 && font.tables.os2.sCapHeight) ? font.tables.os2.sCapHeight / font.unitsPerEm * size : 0.7 * size;
    const path = font.getPath(str, 0, 0, size, { kerning: true, letterSpacing: spacing });
    const polys = flatten(path);
    if (!polys.length) return null;
    let cs = new CrossSection(polys, "NonZero");
    const b = cs.bounds();
    const w = b.max[0] - b.min[0], h = Math.max(capH, b.max[1] - b.min[1]);
    const s = Math.min(W / w, H / h);
    const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
    cs = cs.translate([-cx, -cy]).scale([s, s]);
    return { cs, width: w * s, height: (b.max[1] - b.min[1]) * s, letterH: capH * s };
  }

  // ---------- bentuk dari gambar (bitmap -> kontur) ----------
  // field: Float32Array w*h bernilai 0..1 (tinta = nilai > thr). Hasil: daftar kontur [[x,y],...] dalam piksel.
  function marching(field, w, h, thr) {
    const val = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : field[y * w + x];
    const pts = new Map(), adj = new Map();
    const lerp = (a, b) => { const d = b - a; return Math.abs(d) < 1e-9 ? 0.5 : Math.min(1, Math.max(0, (thr - a) / d)); };
    const edge = (kind, x, y) => {
      const k = kind + x + "," + y;
      if (!pts.has(k)) {
        if (kind === "h") pts.set(k, [x + lerp(val(x, y), val(x + 1, y)), y]);
        else pts.set(k, [x, y + lerp(val(x, y), val(x, y + 1))]);
      }
      return k;
    };
    const link = (a, b) => { (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); };
    for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
      const tl = val(x, y), tr = val(x + 1, y), br = val(x + 1, y + 1), bl = val(x, y + 1);
      const c = (tl > thr ? 8 : 0) | (tr > thr ? 4 : 0) | (br > thr ? 2 : 0) | (bl > thr ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const T = () => edge("h", x, y), B = () => edge("h", x, y + 1), L = () => edge("v", x, y), R = () => edge("v", x + 1, y);
      switch (c) {
        case 1: case 14: link(L(), B()); break;
        case 2: case 13: link(B(), R()); break;
        case 3: case 12: link(L(), R()); break;
        case 4: case 11: link(T(), R()); break;
        case 6: case 9: link(T(), B()); break;
        case 7: case 8: link(T(), L()); break;
        case 5: if ((tl + tr + br + bl) / 4 > thr) { link(L(), T()); link(B(), R()); } else { link(T(), R()); link(L(), B()); } break;
        case 10: if ((tl + tr + br + bl) / 4 > thr) { link(T(), R()); link(L(), B()); } else { link(L(), T()); link(B(), R()); } break;
      }
    }
    const seen = new Set(), loops = [];
    for (const start of adj.keys()) {
      if (seen.has(start)) continue;
      const loop = []; let prev = null, cur = start;
      while (cur && !seen.has(cur)) {
        seen.add(cur); loop.push(pts.get(cur));
        const nb = adj.get(cur); let nxt = null;
        for (const q of nb) if (q !== prev && !seen.has(q)) { nxt = q; break; }
        prev = cur; cur = nxt;
      }
      if (loop.length >= 3) loops.push(loop);
    }
    return loops;
  }
  function polyArea(p) { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[(i + 1) % n]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }
  function dp(pts, tol) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let md = 0, mi = -1;
      const [ax, ay] = pts[a], [bx, by] = pts[b]; const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L; if (d > md) { md = d; mi = i; } }
      if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  function simplifyLoop(loop, tol) {
    // pecah di dua titik berjauhan agar loop tertutup tersederhanakan merata
    let far = 0, fd = 0; for (let i = 1; i < loop.length; i++) { const d = Math.hypot(loop[i][0] - loop[0][0], loop[i][1] - loop[0][1]); if (d > fd) { fd = d; far = i; } }
    const a = dp(loop.slice(0, far + 1), tol), b = dp(loop.slice(far).concat([loop[0]]), tol);
    return a.slice(0, -1).concat(b.slice(0, -1));
  }
  // kontur piksel -> CrossSection mm, dipusatkan, muat dalam W x H (dikali factor); y dibalik (gambar turun -> atas)
  function shapeFromLoops(loops, W, H, factor = 1, tolPx = 0.45) {
    let total = 0; const ar = loops.map((l) => { const a = Math.abs(polyArea(l)); total += a; return a; });
    let kept = loops.filter((_, i) => ar[i] > Math.max(6, total * 0.0002)).map((l) => simplifyLoop(l, tolPx)).filter((l) => l.length >= 3);
    if (!kept.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const l of kept) for (const [x, y] of l) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const bw = x1 - x0, bh = y1 - y0; if (bw < 1 || bh < 1) return null;
    const s = factor * Math.min(W / bw, H / bh), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const polys = kept.map((l) => l.map(([x, y]) => [(x - cx) * s, -(y - cy) * s]));
    const cs = new CrossSection(polys, "EvenOdd");
    return { cs, width: bw * s, height: bh * s, polys };
  }
  // bagian tipis (< 2*r) yang akan hilang: selisih luas sebelum/sesudah pembukaan morfologi
  function thinLoss(cs, r = 0.2) {
    const a0 = cs.area(); if (a0 <= 0) return 0;
    const o = cs.offset(-r, "Round", 2, 12).offset(r, "Round", 2, 12); const a1 = o.area(); o.delete();
    return Math.max(0, (a0 - a1) / a0);
  }

  // ---------- timbul (emboss) menyatu dengan sepatu ----------
  const PROT = 0.7, CH = 0.2, NS = 4, GS = 0.25;
  const em = meta.emboss;
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  function frameFor(foot) {
    if (foot === "R") return { c: em.c, n: em.n, r: em.r, u: em.u };
    const n = [em.n[0], -em.n[1], em.n[2]], r = [-em.r[0], em.r[1], -em.r[2]];
    return { c: [em.c[0], -em.c[1], em.c[2]], n, r, u: cross(n, r) };
  }
  const shoeL = shoe.mirror([0, 1, 0]);
  const shoeOf = (foot) => (foot === "R" ? shoe : shoeL);
  const cropCache = {};
  function crop(foot) {
    if (cropCache[foot]) return cropCache[foot];
    const f = frameFor(foot);
    const T = [f.r[0], f.r[1], f.r[2], 0, f.u[0], f.u[1], f.u[2], 0, f.n[0], f.n[1], f.n[2], 0, f.c[0], f.c[1], f.c[2], 1];
    const box = Manifold.cube([em.W + 6, em.H + 6, 14], true).transform(T);
    return (cropCache[foot] = { m: shoeOf(foot).intersect(box), T, f });
  }
  // matriks balik: dunia -> lokal bidang emboss
  function invT(f) {
    const d = (a) => -(a[0] * f.c[0] + a[1] * f.c[1] + a[2] * f.c[2]);
    return [f.r[0], f.u[0], f.n[0], 0, f.r[1], f.u[1], f.n[1], 0, f.r[2], f.u[2], f.n[2], 0, d(f.r), d(f.u), d(f.n), 1];
  }
  // Tinggi dinding sepatu (lokal z, sisi luar) pada grid xy: lemparan sinar dari atas ke segitiga yang menghadap luar.
  function wallField(loc, x0, y0, nx, ny, st) {
    const g = loc.getMesh(), np = g.numProp, V = g.vertProperties, F = g.triVerts;
    const xe = x0 + nx * st, ye = y0 + ny * st, CS = 1.0, bins = new Map();
    const kk = (i, j) => (i + 4096) * 8192 + (j + 4096);
    for (let t = 0; t < F.length; t += 3) {
      const a = F[t] * np, b = F[t + 1] * np, c = F[t + 2] * np;
      const ax = V[a], ay = V[a + 1], bx = V[b], by = V[b + 1], cx = V[c], cy = V[c + 1];
      if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) <= 1e-9) continue;
      const mnx = Math.min(ax, bx, cx), mxx = Math.max(ax, bx, cx), mny = Math.min(ay, by, cy), mxy = Math.max(ay, by, cy);
      if (mxx < x0 || mnx > xe || mxy < y0 || mny > ye) continue;
      for (let i = Math.floor(mnx / CS); i <= Math.floor(mxx / CS); i++) for (let j = Math.floor(mny / CS); j <= Math.floor(mxy / CS); j++) {
        const k = kk(i, j); let l = bins.get(k); if (!l) bins.set(k, (l = [])); l.push(t);
      }
    }
    const Z = new Float64Array(nx * ny).fill(NaN);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const px = x0 + i * st, py = y0 + j * st, l = bins.get(kk(Math.floor(px / CS), Math.floor(py / CS)));
      if (!l) continue;
      let best = -Infinity;
      for (const t of l) {
        const a = F[t] * np, b = F[t + 1] * np, c = F[t + 2] * np;
        const ax = V[a], ay = V[a + 1], az = V[a + 2], bx = V[b], by = V[b + 1], bz = V[b + 2], cx = V[c], cy = V[c + 1], cz = V[c + 2];
        const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-12) continue;
        const u = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den, v = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den, w = 1 - u - v;
        if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
        const z = u * az + v * bz + w * cz; if (z > best) best = z;
      }
      if (best > -Infinity) Z[j * nx + i] = best;
    }
    // lubang (di luar siluet sepatu) diisi dari tetangga terdekat
    for (let it = 0; it < 400; it++) {
      let miss = 0; const nz = Z.slice();
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if (!Number.isNaN(Z[j * nx + i])) continue;
        let s = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
          const z = Z[jj * nx + ii]; if (!Number.isNaN(z)) { s += z; n++; }
        }
        if (n) nz[j * nx + i] = s / n; else miss++;
      }
      Z.set(nz); if (!miss) break;
    }
    return Z.some(Number.isNaN) ? null : Z;
  }
  // lempeng tertutup di antara dua permukaan tinggi-grid (atas zt, bawah zb)
  function slab(x0, y0, nx, ny, st, zt, zb) {
    const n = nx * ny, vp = new Float32Array(n * 6), tv = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      vp.set([x0 + i * st, y0 + j * st, zt[k]], k * 3); vp.set([x0 + i * st, y0 + j * st, zb[k]], (n + k) * 3);
    }
    const T = (i, j) => j * nx + i, B = (i, j) => n + j * nx + i;
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      tv.push(T(i, j), T(i + 1, j), T(i + 1, j + 1), T(i, j), T(i + 1, j + 1), T(i, j + 1));
      tv.push(B(i, j), B(i + 1, j + 1), B(i + 1, j), B(i, j), B(i, j + 1), B(i + 1, j + 1));
    }
    for (let i = 0; i < nx - 1; i++) {
      tv.push(T(i, 0), B(i, 0), B(i + 1, 0), T(i, 0), B(i + 1, 0), T(i + 1, 0));
      tv.push(T(i, ny - 1), B(i + 1, ny - 1), B(i, ny - 1), T(i, ny - 1), T(i + 1, ny - 1), B(i + 1, ny - 1));
    }
    for (let j = 0; j < ny - 1; j++) {
      tv.push(T(0, j), B(0, j + 1), B(0, j), T(0, j), T(0, j + 1), B(0, j + 1));
      tv.push(T(nx - 1, j), B(nx - 1, j), B(nx - 1, j + 1), T(nx - 1, j), B(nx - 1, j + 1), T(nx - 1, j + 1));
    }
    return new Manifold(new Mesh({ numProp: 3, vertProperties: vp, triVerts: new Uint32Array(tv) }));
  }
  // cs: CrossSection (mm, berpusat) atau null -> sepatu dengan tulisan timbul.
  // Timbul mengikuti lengkung dinding sepatu: tinggi PROT tegak lurus dinding di semua titik, tepi luar dipotong
  // 45 derajat bertingkat (NS lapis) -> tonjolan menggantung paling dalam PROT - CH, bisa dicetak tanpa support.
  function embossShoe(cs, foot) {
    const base = shoeOf(foot);
    if (!cs) return { txt: null, info: null, merge: () => base };
    cs = cs.simplify(0.01).translate([0.0137, 0.0071]);   // geser sangat kecil agar tepi huruf tidak berimpit dengan simpul mesh
    const { m: cp, T, f } = crop(foot);
    const loc = cp.transform(invT(f));
    const rb = cs.bounds(), st = GS;
    const x0 = rb.min[0] - 0.4137, y0 = rb.min[1] - 0.4071;
    const nx = Math.ceil((rb.max[0] - rb.min[0] + 0.8) / st) + 2, ny = Math.ceil((rb.max[1] - rb.min[1] + 0.8) / st) + 2;
    const Z = wallField(loc, x0, y0, nx, ny, st);
    if (!Z) return { txt: null, info: null, merge: () => base };
    // tebal tegak lurus dinding: PROT * sqrt(1 + |grad|^2)
    const P = new Float64Array(nx * ny); let zmin = Infinity, zmax = -Infinity;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, im = Math.max(0, i - 1), ip = Math.min(nx - 1, i + 1), jm = Math.max(0, j - 1), jp = Math.min(ny - 1, j + 1);
      const gx = (Z[j * nx + ip] - Z[j * nx + im]) / ((ip - im) * st), gy = (Z[jp * nx + i] - Z[jm * nx + i]) / ((jp - jm) * st);
      P[k] = Math.min(PROT * 2, PROT * Math.sqrt(1 + gx * gx + gy * gy)); zmin = Math.min(zmin, Z[k]); zmax = Math.max(zmax, Z[k]);
    }
    const parts = [];
    for (let i = 0; i <= NS; i++) {
      const d = (CH * i) / NS;
      const sl = i === 0 ? cs : cs.offset(-d, "Round", 2, 16).simplify(0.01);
      if (sl.isEmpty()) break;
      const zt = new Float64Array(nx * ny), zb = new Float64Array(nx * ny);
      for (let k = 0; k < nx * ny; k++) { zt[k] = Z[k] + P[k] - CH + d; zb[k] = Z[k] - 0.6 + d; }
      parts.push(sl.extrude(16).translate([0, 0, -8]).intersect(slab(x0, y0, nx, ny, st, zt, zb)));
    }
    const txt = Manifold.union(parts).transform(T);
    const info = { relief: zmax - zmin + PROT, protrude: PROT, zmin, zmax };
    return { txt, info, merge: () => base.add(txt) };
  }

  function meshOf(m) {
    const g = m.getMesh();
    return { v: g.vertProperties, f: g.triVerts };
  }

  // ---------- 3MF ----------
  function meshXML(id, name, pid, pidx, msh, dx = 0, dy = 0) {
    const v = msh.v, f = msh.f; const vs = [], ts = [];
    let minz = Infinity; for (let i = 2; i < v.length; i += 3) minz = Math.min(minz, v[i]);
    for (let i = 0; i < v.length; i += 3) vs.push(`<vertex x="${(v[i] + dx).toFixed(6)}" y="${(v[i + 1] + dy).toFixed(6)}" z="${(v[i + 2] - minz).toFixed(6)}"/>`);
    for (let i = 0; i < f.length; i += 3) ts.push(`<triangle v1="${f[i]}" v2="${f[i + 1]}" v3="${f[i + 2]}"/>`);
    return `<object id="${id}" name="${name}" type="model" pid="${pid}" pindex="${pidx}"><mesh><vertices>${vs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object>`;
  }
  // items: [{name, color, colorName, mesh:{v,f}, x, y}]
  async function build3MF(items) {
    const mats = [], matIdx = new Map(), objs = [], build = [];
    items.forEach((it, i) => {
      const key = it.color.toUpperCase();
      if (!matIdx.has(key)) { matIdx.set(key, mats.length); mats.push(`<base name="${it.colorName}" displaycolor="${key}"/>`); }
      const id = i + 2;
      objs.push(meshXML(id, it.name, 1, matIdx.get(key), it.mesh));
      build.push(`<item objectid="${id}" transform="1 0 0 0 1 0 0 0 1 ${it.x.toFixed(3)} ${it.y.toFixed(3)} 0"/>`);
    });
    const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><basematerials id="1">${mats.join("")}</basematerials>${objs.join("")}</resources><build>${build.join("")}</build></model>`;
    const ct = `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
    return zipFiles([["[Content_Types].xml", ct], ["_rels/.rels", rels], ["3D/3dmodel.model", model]]);
  }
  return { shoe, shoeOf, rawMesh, toManifold, meshOf, build3MF, textSection, marching, shapeFromLoops, thinLoss, embossShoe };
}

// ZIP: deflate bila browser mendukung CompressionStream, selain itu tanpa kompresi
async function deflateRaw(u8) {
  if (typeof CompressionStream === "undefined") return null;
  try { const s = new Blob([u8]).stream().pipeThrough(new CompressionStream("deflate-raw")); return new Uint8Array(await new Response(s).arrayBuffer()); } catch (e) { return null; }
}
export async function zipFiles(files) {
  const enc = new TextEncoder(), out = [];
  for (const [name, data] of files) { const raw = typeof data === "string" ? enc.encode(data) : data; out.push([name, raw, await deflateRaw(raw)]); }
  return zipStore(out);
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
export function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const [name, data, comp] of files) {
    const nb = enc.encode(name), raw = typeof data === "string" ? enc.encode(data) : data, crc = crc32(raw);
    const db = comp || raw, method = comp ? 8 : 0;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, method, true); h.setUint32(14, crc, true);
    h.setUint32(18, db.length, true); h.setUint32(22, raw.length, true); h.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(h.buffer), nb, db);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(10, method, true); c.setUint32(16, crc, true);
    c.setUint32(20, db.length, true); c.setUint32(24, raw.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nb);
    off += 30 + nb.length + db.length;
  }
  const csize = central.reduce((a, b) => a + b.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: "model/3mf" });
}
