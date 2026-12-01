# ANZO Studio Revisi — APK Android

Membuka https://fakecuan.github.io/web/anzo/ di dalam aplikasi (tanpa password), jadi fiturnya
selalu versi terbaru tanpa instal ulang. Bagian Android menambah:

- **Buka PDF & Simpan menimpa file aslinya** (izin file disimpan, tetap bisa menimpa setelah aplikasi ditutup).
- **Tempel gambar dari clipboard** (mis. gambar yang disalin dari ChatGPT) dan **Salin gambar** halaman.
- **Kirim ke ChatGPT** lewat menu Bagikan Android (gambar + prompt).
- **Google Drive**: login lewat browser lalu kembali ke aplikasi (skema `anzostudio://auth`,
  diteruskan oleh `sseditor/oauth.html` dengan `state=anzo`).
- "Buka dengan" ANZO Studio untuk file PDF.

APK dibuat otomatis oleh GitHub Actions (`.github/workflows/anzo-apk.yml`) setiap folder
`android-anzo/` berubah, lalu diunggah ke Releases dengan tag `anzo-latest`:

https://github.com/fakecuan/web/releases/download/anzo-latest/ANZO-Studio-Revisi.apk

## Kunci tanda tangan
APK ditandatangani dengan `signing/anzo.jks` (kata sandi ada di workflow) supaya APK baru selalu
bisa dipasang menimpa yang lama. Kalau ingin kunci rahasia, isi secrets `ANZO_KEYSTORE_BASE64`,
`ANZO_KEYSTORE_PASSWORD`, `ANZO_KEY_ALIAS`.
