// Gabung beberapa file 3MF pesanan menjadi satu proyek Bambu Studio.
// Setiap pesanan ditaruh di plate sendiri supaya tata letak aslinya tidak berubah.
import { parse3mf } from './file-tools.js?v=7';
import { B3_TPL } from './b3tpl.js';

const BED = 256, GAP = 1 / 5; // plate Bambu 256 mm, jarak antar plate 20% (sama seperti Bambu Studio)
const xesc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const H = '<?xml version="1.0" encoding="UTF-8"?>';

function settings(colors) {
  const d = JSON.parse(JSON.stringify(B3_TPL)), K = colors.length;
  // Template berasal dari proyek 3 filamen: sesuaikan semua daftar per-filamen ke K filamen
  for (const k in d) {
    const v = d[k]; if (!Array.isArray(v)) continue;
    if ((k === 'inherits_group' || k === 'different_settings_to_system') && v.length === 5) d[k] = [v[0], ...Array.from({ length: K }, (_, i) => v[1 + Math.min(i, 2)]), v[4]];
    else if (v.length === 3) d[k] = Array.from({ length: K }, (_, i) => v[Math.min(i, 2)]);
    else if (k.startsWith('filament_') && v.length > 3 && v.length % 3 === 0) { const m = v.length / 3; d[k] = Array.from({ length: K }, (_, i) => v.slice(Math.min(i, 2) * m, Math.min(i, 2) * m + m)).flat(); }
  }
  d.filament_colour = colors.slice();
  d.filament_map = Array(K).fill('1');
  d.flush_volumes_matrix = Array.from({ length: K * K }, (_, i) => (i % K === ((i / K) | 0)) ? '0' : '280');
  d.flush_volumes_vector = Array(K * 2).fill('140');
  return JSON.stringify(d, null, 4);
}

async function deflate(u8) {
  if (typeof CompressionStream === 'undefined') return null;
  try { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch (e) { return null; }
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
async function zip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const [name, data] of files) {
    const nb = enc.encode(name), raw = typeof data === 'string' ? enc.encode(data) : data, crc = crc32(raw);
    const comp = await deflate(raw), db = comp || raw, method = comp ? 8 : 0;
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
  const csize = central.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'model/3mf' });
}

// sources: [{blob, plateName}] ; onProgress(i, n)
export async function merge3mf(sources, onProgress) {
  const n = sources.length, cols = Math.ceil(Math.sqrt(n)), stride = BED * (1 + GAP);
  const colors = [], cidx = (hex) => { hex = String(hex || '#CCCCCC').slice(0, 7).toUpperCase(); let i = colors.indexOf(hex); if (i < 0) { i = colors.length; colors.push(hex); } return i + 1; };
  const res = [], items = [], cfg = [], plates = [], skipped = [];
  let id = 1;
  for (let s = 0; s < n; s++) {
    onProgress && onProgress(s, n);
    let parsed;
    try { parsed = await parse3mf(sources[s].blob); } catch (e) { skipped.push(sources[s].plateName + ': ' + (e.message || e)); continue; }
    const pi = plates.length, ox = (pi % cols) * stride, oy = -Math.floor(pi / cols) * stride;
    // kelompokkan part per objek asal (label)
    const groups = new Map();
    for (const p of parsed.parts) { const k = p.label || 'Objek'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
    const inst = [];
    for (const [label, ps] of groups) {
      const pids = [];
      for (const p of ps) {
        const m = p.matrix, pos = p.mesh.pos, idx = p.mesh.idx, vs = new Array(pos.length / 3), ts = new Array(idx.length / 3);
        for (let i = 0, j = 0; i < pos.length; i += 3, j++) {
          const x = pos[i], y = pos[i + 1], z = pos[i + 2];
          vs[j] = `<vertex x="${(m[0] * x + m[4] * y + m[8] * z + m[12]).toFixed(3)}" y="${(m[1] * x + m[5] * y + m[9] * z + m[13]).toFixed(3)}" z="${(m[2] * x + m[6] * y + m[10] * z + m[14]).toFixed(3)}"/>`;
        }
        for (let i = 0, j = 0; i < idx.length; i += 3, j++) ts[j] = `<triangle v1="${idx[i]}" v2="${idx[i + 1]}" v3="${idx[i + 2]}"/>`;
        const pid = id++;
        res.push(`<object id="${pid}" type="model"><mesh><vertices>${vs.join('')}</vertices><triangles>${ts.join('')}</triangles></mesh></object>`);
        pids.push({ pid, ext: cidx(p.hex || parsed.colors[(p.ext || 1) - 1]) });
      }
      const oid = id++;
      res.push(`<object id="${oid}" type="model"><components>${pids.map((q) => `<component objectid="${q.pid}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>`).join('')}</components></object>`);
      items.push(`<item objectid="${oid}" transform="1 0 0 0 1 0 0 0 1 ${ox.toFixed(4)} ${oy.toFixed(4)} 0" printable="1"/>`);
      const nm = sources[s].plateName + ' · ' + label;
      cfg.push(`<object id="${oid}"><metadata key="name" value="${xesc(nm)}"/><metadata key="extruder" value="${pids[0].ext}"/>` +
        pids.map((q, k) => `<part id="${q.pid}" subtype="normal_part"><metadata key="name" value="${xesc(nm + (pids.length > 1 ? ' ' + (k + 1) : ''))}"/><metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/><metadata key="extruder" value="${q.ext}"/></part>`).join('') + `</object>`);
      inst.push(`<model_instance><metadata key="object_id" value="${oid}"/><metadata key="instance_id" value="0"/></model_instance>`);
    }
    plates.push(`<plate><metadata key="plater_id" value="${pi + 1}"/><metadata key="plater_name" value="${xesc(sources[s].plateName)}"/><metadata key="locked" value="false"/>${inst.join('')}</plate>`);
    await new Promise((r) => setTimeout(r, 0));
  }
  if (!plates.length) throw new Error('Tidak ada file yang bisa dibaca' + (skipped.length ? ': ' + skipped.join('; ') : ''));
  const model = H + `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><metadata name="Application">BambuStudio-02.08.02.61</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><metadata name="Title">Divalicious - gabungan pesanan</metadata><resources>${res.join('')}</resources><build>${items.join('')}</build></model>`;
  const blob = await zip([
    ['[Content_Types].xml', H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', model],
    ['Metadata/model_settings.config', H + `<config>${cfg.join('')}${plates.join('')}</config>`],
    ['Metadata/project_settings.config', settings(colors.length ? colors : ['#CCCCCC'])],
    ['Metadata/slice_info.config', H + '<config><header><header_item key="X-BBL-Client-Type" value="slicer"/><header_item key="X-BBL-Client-Version" value="02.08.02.61"/></header></config>'],
  ]);
  return { blob, plates: plates.length, colors, skipped };
}
