# Divalicious Admin — APK Android

APK ini membuka https://fakecuan.github.io/web/3dnew/admin/ (admin pesanan Divalicious Studio) di dalam aplikasi,
dan membunyikan notifikasi setiap ada order baru masuk, walau aplikasi sedang ditutup.

- Dibuat otomatis oleh GitHub Actions (`.github/workflows/divalicious-admin-apk.yml`) dan diunggah ke **Releases**.
- Link unduh tetap: https://github.com/fakecuan/web/releases/download/divalicious-admin-apk-latest/Divalicious-Admin.apk
- Isi admin ikut ter-update setiap kali `3dnew/admin/index.html` diperbarui, tanpa instal ulang APK.
- Notifikasi: `form/orders-db.js` mengirim pesan singkat ke topik ntfy `divalicious-order-…`;
  layanan di `android-order-notify/` mendengarkan topik itu dan membunyikan suara `order_chime.wav`.
- Ditandatangani dengan `signing/divalicious-admin.jks`. Pakai kunci yang sama terus supaya APK baru bisa dipasang menimpa yang lama.
- Jendela MakerWorld (`android-makerworld-capture/`): dari Pesanan khusus di admin, tombol Jelajah MakerWorld membuka MakerWorld di dalam aplikasi.
  Unduhan 3MF ditangkap ke cache aplikasi (tidak tersimpan di HP), lalu admin membaca dan mengunggahnya ke pesanan khusus.
- Sidik jari: plugin `@aparajita/capacitor-biometric-auth` + `@aparajita/capacitor-secure-storage` (sama dengan D.VA Admin).
  Halaman admin memanggil metode native-nya langsung (`checkBiometry`, `internalAuthenticate`, `internalGetItem/SetItem/RemoveItem`),
  karena halaman dimuat dari situs dan pembungkus JS plugin tidak ikut. Password disimpan per pengguna di Android Keystore.
- Build dari branch selain main (Actions → Run workflow) tidak menimpa rilis; APK-nya diunggah sebagai artifact.
