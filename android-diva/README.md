# Diva Skate Skinsuit — APK Android

Aplikasi Android ini membuka https://fakecuan.github.io/web/sseditor/ di dalam aplikasi,
jadi isinya selalu versi terbaru tanpa instal ulang. Bagian Android hanya menambah:

- **Buka & Simpan menimpa file yang sama** (.zprj / .json) lewat penyimpanan Android.
- **"Buka dengan" Diva Skate Skinsuit** dari File Manager / WhatsApp.
- **Simpan di latar belakang** (APK 1.9 ke atas): file diunggah ke Google Drive / ditulis ke perangkat oleh layanan
  Android (`SaveService`), jadi tetap jalan saat pindah aplikasi. Progres, berhasil, dan gagal tampil di bar notifikasi.
- **Unduh di latar belakang** (APK 1.11 ke atas): file dari Google Drive diunduh oleh `SaveService` + `DriveDownload`,
  dilanjutkan otomatis kalau koneksi putus, lalu dibuka di tab yang memintanya. Kalau halamannya sempat hilang, file
  yang sudah lengkap dibuka di tab kosong / tab baru saat aplikasi tampil lagi.
- **Update dari dalam aplikasi** (APK 1.10 ke atas, cara yang sama dengan Divcut): `UpdateCheck` membaca `version.json`
  di Releases saat aplikasi dibuka dan sekitar tiap 6 jam, lalu `UpdateActivity` mengunduh, memeriksa (utuh, aplikasi dan
  kunci sama, versi lebih baru), menunggu simpanan selesai, mencadangkan tab, dan membuka layar pasang Android.
  Isi `catatan-versi.txt` tampil di jendela "Versi baru tersedia"; ganti setiap kali merilis APK.
- **Bagikan** video 360° langsung ke Instagram.
- Tombol kembali menutup jendela di aplikasi dulu.

APK dibuat otomatis oleh GitHub Actions (`.github/workflows/diva-skinsuit-apk.yml`) setiap folder
`android-diva/` berubah, lalu diunggah ke Releases dengan tag `diva-skinsuit-latest`:

https://github.com/fakecuan/web/releases/download/diva-skinsuit-latest/DivaSkateSkinsuit.apk

## Kunci tanda tangan
APK ditandatangani dengan `signing/diva-skinsuit.jks` (kata sandi ada di workflow) supaya APK baru
selalu bisa dipasang menimpa yang lama. Karena repo ini publik, kunci ini bisa dilihat orang lain;
pasang APK hanya dari link Releases di atas. Kalau ingin kunci rahasia, isi secrets
`DIVA_KEYSTORE_BASE64`, `DIVA_KEYSTORE_PASSWORD`, `DIVA_KEY_ALIAS` — workflow otomatis memakainya
(tetapi APK lama harus dihapus dulu sekali karena kuncinya berbeda).
