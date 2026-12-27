#!/bin/bash
# Pakai: cek-play.sh berkas.aab. Gagal kalau versi Google Play berisi bagian update APK sendiri.
set -euo pipefail
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
unzip -q "$1" 'base/manifest/*' 'base/dex/*' -d "$T"
[ -s "$T/base/manifest/AndroidManifest.xml" ] && [ -s "$T/base/dex/classes.dex" ] || { echo "::error::Isi AAB tidak terbaca"; exit 1; }
for w in REQUEST_INSTALL_PACKAGES UpdateActivity UpdateCheck UpdateReceiver MY_PACKAGE_REPLACED diva-skate-latest; do
  if grep -raq -- "$w" "$T"; then echo "::error::Versi Google Play masih berisi $w"; exit 1; fi
done
# pembanding: pencarian di atas memang bisa menemukan isi berkasnya
grep -raq "POST_NOTIFICATIONS" "$T/base/manifest" && grep -raq "divaskate/MainActivity" "$T/base/dex"
echo "Versi Google Play bersih dari update APK sendiri"
