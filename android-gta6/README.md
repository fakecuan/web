# Panduan Leonida — APK Android

Aplikasi Android ini membuka https://fakecuan.github.io/web/gta6/ (panduan fan GTA 6: misi semua chapter,
peta rahasia, uang, senjata, tips, dan kabar komunitas). Isi ikut ter-update tanpa instal ulang, dan
setelah dibuka sekali tetap bisa dipakai offline dari cache.

Kabar komunitas ada di `gta6/news.json`. Setiap item baru memunculkan notifikasi di dalam aplikasi saat dibuka.

APK dibuat otomatis oleh GitHub Actions (`.github/workflows/gta6-apk.yml`) setiap folder
`android-gta6/` berubah, lalu diunggah ke Releases dengan tag `gta6-latest`:

https://github.com/fakecuan/web/releases/download/gta6-latest/Panduan-Leonida.apk

## Kunci tanda tangan
APK ditandatangani dengan `signing/gta6.jks` (kata sandi ada di workflow) supaya APK baru selalu
bisa dipasang menimpa yang lama. Kalau ingin kunci rahasia, isi secrets `GTA6_KEYSTORE_BASE64`,
`GTA6_KEYSTORE_PASSWORD`, `GTA6_KEY_ALIAS`.

Panduan fan, tidak berafiliasi dengan Rockstar Games.
