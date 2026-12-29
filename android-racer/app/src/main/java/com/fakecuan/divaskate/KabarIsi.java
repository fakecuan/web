package com.fakecuan.divaskate;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pemberitahuan isi game baru (GAME_VER di racer/index.html), untuk APK dan versi Google Play. Tidak ada hubungannya
 * dengan APK baru: isi game diambil sendiri oleh aplikasi (GameFiles) dan dimuat sendiri oleh game saat pemain diam di menu.
 * - Aplikasi tertutup: satu notifikasi per versi ("sudah ada").
 * - Aplikasi terbuka: setelah versi baru berjalan, satu jendela per versi ("sudah diperbarui") di menu utama.
 *   Kalau notifikasinya sudah muncul untuk versi itu, di dalam aplikasi cukup tulisan singkat.
 */
final class KabarIsi {
    static final String CH = "diva_isi";
    static final int NOTIF_ID = 9401;
    /** jarak antar pengecekan di latar; tugasnya menumpang NotifJob */
    static final long JEDA_LATAR = 50 * 60 * 1000L;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("kabar_isi", Context.MODE_PRIVATE); }

    /** Versi yang sudah ada sebelum pengecekan pertama tidak perlu dikabarkan. */
    static void patokan(Context c, String v) {
        SharedPreferences p = prefs(c);
        if (v != null && p.getString("tahu", null) == null) p.edit().putString("tahu", v).apply();
    }

    // ---------- aplikasi tertutup ----------

    /** Dipanggil dari NotifJob, di thread latar. */
    static void latar(Context c) {
        if (Notif.foreground) return;
        SharedPreferences p = prefs(c);
        long now = System.currentTimeMillis(), lalu = now - p.getLong("cek", 0);
        if (lalu >= 0 && lalu < JEDA_LATAR) return;
        p.edit().putLong("cek", now).apply();
        // di jaringan berbayar hanya ujung berkas yang dibaca; isi lengkap diambil saat aplikasi dibuka
        boolean hemat = true;
        try { hemat = c.getSystemService(ConnectivityManager.class).isActiveNetworkMetered(); } catch (Exception e) { }
        GameFiles.Isi i = GameFiles.cek(c, hemat);
        if (i == null || Notif.foreground || i.ver.equals(p.getString("notif", ""))) return;
        p.edit().putString("notif", i.ver).apply();
        notifikasi(c, i);
    }

    static void notifikasi(Context c, GameFiles.Isi i) {
        try {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            NotificationChannel ch = new NotificationChannel(CH, "Game versi baru", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Pemberitahuan saat isi game Diva Skate diperbarui");
            nm.createNotificationChannel(ch);
            String ajak = "Ketuk untuk membuka. Game diperbarui sendiri.";
            Intent buka = new Intent(c, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            nm.notify(NOTIF_ID, new Notification.Builder(c, CH)
                .setSmallIcon(R.drawable.ic_notif)
                .setColor(0xFF1B5CC4)
                .setContentTitle("Diva Skate v" + i.ver + " sudah ada")
                .setContentText(i.judul.isEmpty() ? ajak : i.judul)
                .setStyle(new Notification.BigTextStyle().bigText((i.judul.isEmpty() ? "" : i.judul + "\n") + ajak))
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, NOTIF_ID, buka, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
                .build());
        } catch (Exception e) { }
    }

    // ---------- aplikasi terbuka ----------

    static final Handler H = new Handler(Looper.getMainLooper());
    static int giliran;

    /** Tunggu menu utama, lalu bandingkan versi yang sedang berjalan dengan versi terakhir yang sudah dikabarkan. */
    static void layar(MainActivity a) { tunggu(a, ++giliran, 0); }

    static void tunggu(MainActivity a, int g, int tenang) {
        H.postDelayed(() -> {
            if (g != giliran || !Notif.foreground || a.isFinishing() || a.isDestroyed()) return; // dimulai lagi di onResume
            if (a.adaJendela()) { tunggu(a, g, 0); return; }
            a.web.evaluateJavascript("(function(){var v=document.getElementById('gameVer');return " + MainActivity.SIBUK
                + "+'|'+(v?v.textContent:'')})()", r -> {
                if (g != giliran) return;
                String s = String.valueOf(r).replace("\"", "");
                if (s.startsWith("1")) { tunggu(a, g, 0); return; }
                Matcher m = Pattern.compile("v([0-9]+(?:\\.[0-9]+)+)").matcher(s);
                if (!m.find()) return; // halaman game belum ada; dimulai lagi saat halaman selesai dimuat
                // dua kali berturut-turut di menu: sesudah diperbarui, game bisa langsung melanjutkan ke RANKED atau online
                if (tenang < 1) { tunggu(a, g, tenang + 1); return; }
                banding(a, g, m.group(1));
            });
        }, 2500);
    }

    static void banding(MainActivity a, int g, String v) {
        SharedPreferences p = prefs(a);
        String tahu = p.getString("tahu", null);
        if (tahu == null) { patokan(a, v); return; }
        if (!GameFiles.newer(v, tahu)) return;
        final Context app = a.getApplicationContext();
        new Thread(() -> {
            GameFiles.Isi i = GameFiles.berita(GameFiles.isiAktif(app), v);
            H.post(() -> tampil(a, g, i, tahu));
        }, "kabar-isi").start();
    }

    static void tampil(MainActivity a, int g, GameFiles.Isi i, String tahu) {
        if (g != giliran || !Notif.foreground || a.isFinishing() || a.isDestroyed()) return;
        if (a.adaJendela()) { tunggu(a, g, 0); return; }
        SharedPreferences p = prefs(a);
        p.edit().putString("tahu", i.ver).apply();
        try { a.getSystemService(NotificationManager.class).cancel(NOTIF_ID); } catch (Exception e) { }
        if (i.ver.equals(p.getString("notif", ""))) {
            Toast.makeText(a, "Game sudah diperbarui ke v" + i.ver, Toast.LENGTH_LONG).show();
            return;
        }
        a.jendela(new android.app.AlertDialog.Builder(a)
            .setTitle("Game sudah diperbarui ke v" + i.ver)
            .setMessage(i.judul.isEmpty() ? "Isi game terbaru sudah terpasang. Avatar, setelan, dan akunmu tetap ada."
                : i.judul + (i.teks.isEmpty() ? "" : "\n\n" + i.teks))
            .setPositiveButton("Oke", null), () -> { // pemain keburu masuk lomba: tutup, kabarkan lagi di menu utama
                p.edit().putString("tahu", tahu).apply();
                layar(a);
            });
    }

    private KabarIsi() { }
}
