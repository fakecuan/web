# Diva Skate — APK Android

Aplikasi Android ini membuka game https://fakecuan.github.io/web/racer/ di dalam aplikasi
(layar penuh, posisi tegak, layar tidak mati saat main). Isinya selalu versi terbaru:
setiap `racer/index.html` diperbarui, aplikasi ikut terbaru tanpa instal ulang.

APK dibuat otomatis oleh GitHub Actions (`.github/workflows/diva-skate-apk.yml`) setiap folder
`android-racer/` berubah (atau dijalankan manual dari tab Actions), lalu diunggah ke Releases:

https://github.com/fakecuan/web/releases/download/diva-skate-latest/DivaSkate.apk

## Update dari dalam aplikasi (APK 1.16 ke atas, cara yang sama dengan Divcut)
- `UpdateCheck` membaca `version.json` di Releases saat aplikasi dibuka, saat dibuka kembali
  dari latar (paling sering 5 menit sekali), dan sekitar tiap 6 jam. Jendela
  "Versi baru tersedia" hanya muncul saat pemain di menu utama, jadi balapan tidak terganggu.
- `UpdateActivity` mengunduh, memeriksa (utuh, aplikasi dan kunci sama, versi lebih baru), lalu membuka layar
  pasang Android. Tombol UPDATE APLIKASI di Kabar juga membuka layar ini.
- Isi `catatan-versi.txt` tampil di jendela itu; ganti setiap kali merilis APK.
- Semuanya ada di `app/src/apk` dan **tidak ikut** di versi Google Play (`PLAY=1` memakai `app/src/play`),
  karena Google Play melarang aplikasi memperbarui dirinya sendiri. `cek-play.sh` menghentikan build kalau sampai ikut.

## Isi game baru (APK 1.18 ke atas, juga di versi Google Play)
- `GameFiles` mengecek `racer/index.html` di GitHub Pages saat aplikasi dibuka, dibuka kembali, atau diminta game
  (`DivaApp.cekIsi`). Kalau `GAME_VER` naik, isinya disimpan dan game memuatnya sendiri saat pemain diam di menu.
- `KabarIsi` memberi kabar sekali per versi: jendela "Game sudah diperbarui" di menu utama, atau notifikasi HP kalau
  aplikasi sedang tertutup (dicek sekitar tiap jam lewat `NotifJob`). Judul dan teksnya dari catatan versi pertama di
  `NEWS_BUILTIN`, bentuk `t:'v2.25: Judul',b:'Teks'`; tanpa catatan itu yang tampil hanya nomor versinya.

Tombol kembali HP: menutup pop up / kembali ke menu sebelumnya di game; di menu utama,
tekan dua kali untuk keluar.

## Kunci tanda tangan
APK ditandatangani dengan `signing/diva-skate.jks` (kata sandi ada di workflow) supaya APK baru
bisa dipasang menimpa yang lama. Repo ini publik, jadi pasang APK hanya dari link Releases di atas.
Untuk kunci rahasia, isi secrets `RACER_KEYSTORE_BASE64`, `RACER_KEYSTORE_PASSWORD`, `RACER_KEY_ALIAS`.
