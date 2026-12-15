# Library lokal 3MF Editor HP

Salinan library yang dulu diambil dari CDN, supaya editor tetap jalan tanpa internet.
Versinya sama persis dengan yang dipakai sebelumnya (diambil dari npm). Lisensi ada di tiap folder.

| Folder | Paket | Lisensi |
|---|---|---|
| three@0.160.0 | three (build/three.module.min.js + 3 addon) | MIT |
| three-mesh-bvh@0.7.6 | three-mesh-bvh (build/index.module.js) | MIT |
| manifold-3d@3.5.5 | manifold-3d (manifold.js; WASM tetap di index.html) | Apache-2.0 |
| jszip@3.10.1 | jszip (dist/jszip.min.js) | MIT / GPLv3 |
| opentype.js@1.3.4 | opentype.js (dist/opentype.min.js) | MIT |
| fonts | Inter variable, latin + latin-ext (@fontsource-variable/inter 5.3.2) | SIL OFL 1.1 |

Kalau mengganti versi library: buat folder baru dengan nomor versi baru, ubah jalurnya di
`index.html` (bagian `LIB`) dan daftar `CORE` di `sw.js`, lalu naikkan versi aplikasi.
