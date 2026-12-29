package com.fakecuan.divaskate;

import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Cek APK baru (version.json di rilis diva-skate-latest), caranya sama seperti Divcut: saat aplikasi dibuka muncul
 * jendela Perbarui / Nanti, dan tiap sekitar 6 jam dicek di latar (satu notifikasi per versi).
 * Keduanya membuka UpdateActivity, yang mengunduh lalu membuka layar pasang Android.
 */
public class UpdateCheck extends JobService {
    static final String REL = "https://github.com/fakecuan/web/releases/download/diva-skate-latest/";
    static final String APK = "DivaSkate.apk";
    /** saluran notifikasi yang sama dengan APK 1.15 ke bawah */
    static final String CHANNEL = "app_update_v1";
    static final int JOB_ID = 9311, OLD_JOB_ID = 9301, NOTIF_ID = 9302;
    static final String PREFS = "update_check";
    /** versi yang jendelanya sudah tampil sejak aplikasi dibuka; versi yang masih menunggu menu utama */
    static int shownCode, turn;
    static Info waiting;
    static long lastRun;

    static class Info {
        int code;
        long size;
        String name, notes, sha;
    }

    static int code(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode;
        } catch (Exception e) {
            return Integer.MAX_VALUE;
        }
    }

    static String name(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    static HttpURLConnection open(String file) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(REL + file + "?t=" + System.currentTimeMillis()).openConnection();
        h.setConnectTimeout(15000);
        h.setReadTimeout(30000);
        h.setUseCaches(false);
        if (h.getResponseCode() != 200) {
            int r = h.getResponseCode();
            h.disconnect();
            throw new Exception("server " + r);
        }
        return h;
    }

    /** Keterangan rilis terbaru. Jalankan di thread latar. */
    static Info latest() throws Exception {
        HttpURLConnection h = open("version.json");
        try (InputStream in = h.getInputStream()) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] b = new byte[4096];
            int n;
            while ((n = in.read(b)) > 0 && bo.size() < 65536) bo.write(b, 0, n);
            JSONObject j = new JSONObject(bo.toString("UTF-8"));
            Info i = new Info();
            i.code = j.getInt("versionCode");
            i.name = j.getString("versionName");
            i.size = j.getLong("size");
            i.sha = j.getString("sha256");
            i.notes = j.optString("notes", "").trim();
            if (i.notes.length() > 400) i.notes = i.notes.substring(0, 400);
            return i;
        } finally {
            h.disconnect();
        }
    }

    /** Versi yang lebih baru dari yang terpasang, atau null (sudah terbaru / tidak ada internet). */
    static Info newer(Context c) {
        try {
            Info i = latest();
            return i.code > code(c) ? i : null;
        } catch (Exception e) {
            return null;
        }
    }

    /** jarak antar pengecekan selama aplikasi hidup */
    static final long JEDA = 5 * 60 * 1000L;

    /** Panggil di onResume() MainActivity: saat aplikasi dibuka dan setiap kali dibuka kembali. */
    static void run(MainActivity a) {
        schedule(a);
        long now = SystemClock.elapsedRealtime();
        if (lastRun != 0 && now - lastRun < JEDA && waiting == null) return;
        lastRun = now;
        Info w = waiting;
        if (w != null) { // sudah ketahuan, belum sempat ditampilkan
            offer(a, w, ++turn);
            return;
        }
        Context app = a.getApplicationContext();
        new Thread(() -> {
            Info i = newer(app);
            if (i != null) new Handler(Looper.getMainLooper()).post(() -> offer(a, i, ++turn));
        }, "cek-update").start();
    }

    /** Tunggu sampai pemain ada di menu utama, baru tampilkan jendela, supaya balapan tidak terganggu. */
    static void offer(MainActivity a, Info i, int t) {
        if (t != turn || shownCode == i.code) return;
        waiting = i;
        // saat aplikasi ditinggal, berhenti; run() di onResume memulainya lagi
        if (a.isFinishing() || a.isDestroyed() || !Notif.foreground) return;
        Runnable again = () -> new Handler(Looper.getMainLooper()).postDelayed(() -> offer(a, i, t), 3000);
        if (a.adaJendela()) {
            again.run();
            return;
        }
        a.web.evaluateJavascript(MainActivity.SIBUK, r -> {
            if (t != turn) return;
            if ("1".equals(r) || !Notif.foreground || a.adaJendela()) again.run();
            else dialog(a, i);
        });
    }

    static void dialog(MainActivity a, Info i) {
        waiting = null;
        if (a.isFinishing() || a.isDestroyed()) return;
        SharedPreferences sp = a.getSharedPreferences(PREFS, MODE_PRIVATE);
        if (System.currentTimeMillis() - sp.getLong("nanti_" + i.code, 0) < 24L * 3600 * 1000) return;
        shownCode = i.code;
        a.jendela(new AlertDialog.Builder(a)
                    .setTitle("Versi baru tersedia")
                    .setMessage("Diva Skate versi " + i.name + " sudah ada (kamu memakai " + name(a) + ")."
                            + (i.notes.isEmpty() ? "" : "\n\n" + i.notes)
                            + "\n\nTekan Perbarui, lalu setujui pemasangannya di layar Android. Avatar, setelan, dan akunmu tetap ada.")
                    .setPositiveButton("Perbarui", (d, w) -> {
                        try {
                            a.startActivity(new Intent(a, UpdateActivity.class));
                        } catch (Exception e) {
                            browser(a);
                        }
                    })
                    .setNegativeButton("Nanti", (d, w) ->
                            sp.edit().putLong("nanti_" + i.code, System.currentTimeMillis()).apply()),
                () -> { // pemain keburu masuk lomba: tawarkan lagi di menu utama
                    shownCode = 0;
                    offer(a, i, ++turn);
                });
    }

    /** cadangan kalau pasang dari dalam aplikasi gagal */
    static void browser(Context c) {
        try {
            c.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(REL + APK)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception ignored) {
        }
    }

    // ---------- notifikasi ----------

    static void note(Context c, String title, String text, Intent open) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Update aplikasi", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Pemberitahuan saat ada versi APK baru");
            nm.createNotificationChannel(ch);
            PendingIntent pi = PendingIntent.getActivity(c, 9304, open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                    PendingIntent.FLAG_CANCEL_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            nm.notify(NOTIF_ID, new Notification.Builder(c, CHANNEL)
                    .setSmallIcon(android.R.drawable.stat_sys_download_done)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setStyle(new Notification.BigTextStyle().bigText(text))
                    .setAutoCancel(true)
                    .setContentIntent(pi)
                    .build());
        } catch (Exception ignored) {
        }
    }

    static void unnote(Context c) {
        try {
            ((NotificationManager) c.getSystemService(NOTIFICATION_SERVICE)).cancel(NOTIF_ID);
        } catch (Exception ignored) {
        }
    }

    // ---------- cek berkala ----------

    static void schedule(Context c) {
        try {
            JobScheduler js = c.getSystemService(JobScheduler.class);
            js.cancel(OLD_JOB_ID); // pengecek APK 1.15 ke bawah
            for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == JOB_ID) return;
            js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(c, UpdateCheck.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPeriodic(6L * 3600 * 1000)
                    .setPersisted(true)
                    .build());
        } catch (Exception ignored) {
        }
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        Context c = getApplicationContext();
        new Thread(() -> {
            Info i = newer(c);
            SharedPreferences sp = c.getSharedPreferences(PREFS, MODE_PRIVATE);
            if (i != null && sp.getInt("kabar", -1) != i.code) {
                sp.edit().putInt("kabar", i.code).apply();
                note(c, "Diva Skate " + i.name + " sudah ada",
                        (i.notes.isEmpty() ? "" : i.notes + "\n") + "Ketuk untuk mengunduh dan memasang.",
                        new Intent(c, UpdateActivity.class));
            }
            jobFinished(p, false);
        }, "cek-update-berkala").start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        return true;
    }
}
