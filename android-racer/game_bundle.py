#!/usr/bin/env python3
"""Salin racer/index.html ke aset aplikasi Android (game tertanam).
Aturan ubahan harus sama dengan GameFiles.transform() di MainActivity (pembaruan hybrid)."""
import sys, os
root = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(root, '..', 'racer', 'index.html')
dst = os.path.join(root, 'app', 'src', 'main', 'assets', 'game', 'index.html')
RULES = [
    ('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js', 'vendor/supabase.js'),
    ('<link href="https://fonts.googleapis.com/css2?family=Exo+2:ital,wght@0,600;0,800;1,700;1,800;1,900&display=swap" rel="stylesheet">', '<link href="fonts/exo2.css" rel="stylesheet">'),
    ('<link rel="preconnect" href="https://fonts.googleapis.com">', ''),
    ('<link rel=manifest href="manifest.webmanifest">', ''),
    ('<head>', '<head><script>try{if(window.DivaApp&&DivaApp.takeMigration){var m=DivaApp.takeMigration();if(m){m=JSON.parse(m);for(var k in m)if(localStorage.getItem(k)===null)localStorage.setItem(k,m[k])}}if(!localStorage.getItem("skate_session")&&window.DivaApp&&DivaApp.savedSession){var s=DivaApp.savedSession();if(s)localStorage.setItem("skate_session",s)}}catch(e){}</script>'),
]
s = open(src, encoding='utf-8').read()
for a, b in RULES:
    if a not in s and a != '<head>':
        print('peringatan: tidak ditemukan:', a[:70])
    s = s.replace(a, b, 1)
os.makedirs(os.path.dirname(dst), exist_ok=True)
open(dst, 'w', encoding='utf-8').write(s)
import re
m = re.search(r"GAME_VER='([0-9.]+)'", s)
print('game tertanam versi', m.group(1) if m else '?', '->', dst)
