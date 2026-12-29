# isi.py VERSI keluaran : isi game tiruan (nomor versi lain + kait uji). VERSI "-" = versi asli, hanya kait.
import sys,re
v,out=sys.argv[1:3];s=open('racer/index.html',encoding='utf-8').read()
k="<script>\n(()=>{\n'use strict';\n";i=s.rindex(k)+len(k);s=s[:i]+"window.__UJI=c=>eval(c);\n"+s[i:]
if v!='-':
    s,n=re.subn(r"GAME_VER='[0-9.]+'",f"GAME_VER='{v}'",s,count=1);assert n==1
    a='NEWS_BUILTIN=[\n';assert s.count(a)==1
    s=s.replace(a,a+f" {{d:'2026-12-29',i:'🧪',t:'v{v}: Kabar Uji {v}',b:'Catatan uji pertama, dengan <b>tebal</b> dan tanda \\'petik\\'. Avatar tetap ada.',act:'best'}},\n")
open(out,'w',encoding='utf-8').write(s)
