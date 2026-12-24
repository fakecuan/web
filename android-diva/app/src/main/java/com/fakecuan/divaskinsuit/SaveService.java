package com.fakecuan.divaskinsuit;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Simpan dan unduh di latar belakang. Selama ada pekerjaan berjalan, layanan ini aktif (foreground service) supaya Android
 * tidak menghentikan aplikasi saat pengguna pindah ke aplikasi lain, dan menampilkan progresnya di bar notifikasi.
 *
 * Hold = halaman web sedang menyiapkan file (masih butuh WebView).
 * Job  = file sudah lengkap di memori aplikasi; unggah / tulis dikerjakan di sini tanpa halaman web.
 *        Unduhan dari Drive (load) juga Job; setelah lengkap, Hold "open" menjaga aplikasi selama halaman membuka filenya.
 */
public class SaveService extends Service {
    static final String CH_RUN = "simpan_proses_v1", CH_DONE = "simpan_hasil_v1", PREFS = "simpan_berjalan";
    static final int ID_RUN = 7001, ID_DONE = 7002, ID_ASK = 7003, ID_LOAD = 7005;
    /** halaman tidak memberi kabar selama ini = dianggap berhenti */
    static final long HOLD_MS = 15 * 60 * 1000, OPEN_MS = 3 * 60 * 1000;

    static class Hold {
        String name, text = "";
        int pct = -1;
        /** file unduhan sedang dibuka halaman */
        boolean open;
        long seen = System.currentTimeMillis();
    }

    static class Job {
        String id, name;
        boolean drive;
        volatile String state = "run", msg = "", result = "";
        volatile int code;
        volatile long sent, total;
        volatile boolean waiting;
        // unduhan
        boolean load;
        DriveDownload dl;
        File file;
        /** {name, gd} untuk dibuka lagi kalau halamannya hilang; kosong = hanya bisa dipakai halaman yang memintanya */
        String again = "";
        /** halaman yang memintanya sudah tidak ada */
        volatile boolean orphan;
    }

    static final Map<String, Hold> HOLDS = new LinkedHashMap<>();
    static final Map<String, Job> JOBS = new LinkedHashMap<>();
    static final Handler MAIN = new Handler(Looper.getMainLooper());
    static SaveService self;
    static boolean ticking;
    static String shown = "";

    PowerManager.WakeLock wake;
    int startId;

    // ---------- dipanggil dari jembatan halaman ----------

    static String hold(Context c, String name) {
        Hold h = new Hold();
        h.name = name;
        String id = "h" + UUID.randomUUID().toString().substring(0, 8);
        synchronized (JOBS) {
            HOLDS.put(id, h);
        }
        mark(c, id, name);
        up(c);
        return id;
    }

    static boolean holdText(String id, String name, String text, int pct) {
        synchronized (JOBS) {
            Hold h = HOLDS.get(id);
            if (h == null) return false;
            if (name != null && !name.isEmpty()) h.name = name;
            h.text = text == null ? "" : text;
            h.pct = pct;
            h.seen = System.currentTimeMillis();
            return true;
        }
    }

    /** msg kosong = selesai / dibatalkan tanpa pemberitahuan */
    static void release(Context c, String id, String msg) {
        Hold h;
        synchronized (JOBS) {
            h = HOLDS.remove(id);
        }
        unmark(c, id);
        if (h != null && msg != null && !msg.isEmpty()) {
            if (h.open) failedLoad(c, h.name, msg);
            else failed(c, h.name, msg);
        }
        kick();
    }

    /** halaman web hilang (ditutup / dimuat ulang / kehabisan memori) saat masih menyiapkan file */
    static void releaseAll(Context c, String msg) {
        orphans(c);
        String[] ids;
        synchronized (JOBS) {
            ids = HOLDS.keySet().toArray(new String[0]);
        }
        for (String id : ids) release(c, id, msg);
    }

    static Job drive(Context c, File spool, String name, String url, String method, String token, String meta, String mime) {
        Job j = add(c, name, true, spool.length());
        new Thread(() -> {
            try {
                DriveUpload u = new DriveUpload(spool, url, method, token, meta, mime, new DriveUpload.Host() {
                    @Override
                    public void sent(long n, long total) {
                        j.sent = n;
                    }

                    @Override
                    public void waiting(boolean w) {
                        j.waiting = w;
                    }

                    @Override
                    public boolean online() {
                        return SaveService.online(c);
                    }
                });
                j.result = u.run();
                finish(c, j, spool, null, 0);
            } catch (DriveUpload.Fail e) {
                finish(c, j, spool, e.getMessage(), e.code);
            } catch (Throwable e) {
                finish(c, j, spool, String.valueOf(e.getMessage()), 0);
            }
        }, "simpan-drive").start();
        return j;
    }

    static Job device(Context c, File spool, String name, Uri uri, File file) {
        Job j = add(c, name, false, spool.length());
        new Thread(() -> {
            try {
                if (file != null) toFile(j, spool, file);
                else toUri(c, j, spool, uri);
                finish(c, j, spool, null, 0);
            } catch (Throwable e) {
                finish(c, j, spool, "Tidak bisa menulis file: " + e.getMessage(), 0);
            }
        }, "simpan-perangkat").start();
        return j;
    }

    // ---------- unduhan dari Google Drive ----------

    static Job load(Context c, String fileId, String name, String token, long size, String again) {
        Job j = new Job();
        j.load = true;
        j.again = again;
        add(c, j, name, true, Math.max(0, size), "u");
        j.file = new File(loadDir(c), j.id + ".bin");
        j.dl = new DriveDownload(j.file, fileId, token, size, new DriveUpload.Host() {
            @Override
            public void sent(long n, long total) {
                j.sent = n;
                if (total > 0) j.total = total;
            }

            @Override
            public void waiting(boolean w) {
                j.waiting = w;
            }

            @Override
            public boolean online() {
                return SaveService.online(c);
            }
        });
        new Thread(() -> {
            String err = null;
            int code = 0;
            try {
                j.dl.run();
            } catch (DriveUpload.Fail e) {
                err = e.getMessage();
                code = e.code;
            } catch (Throwable e) {
                err = String.valueOf(e.getMessage());
            }
            loaded(c, j, err, code);
        }, "unduh-drive").start();
        return j;
    }

    private static void loaded(Context c, Job j, String err, int code) {
        boolean deliver = false, lost;
        synchronized (JOBS) { // bergantian dengan orphans()
            lost = j.orphan && j.again.isEmpty();
            if (err == null && !lost) {
                if (!j.again.isEmpty()) try (FileOutputStream o = new FileOutputStream(record(j.file))) {
                    o.write(j.again.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                } catch (IOException ignored) {
                }
                deliver = j.orphan;
                if (!deliver) opening(j.id, j.name);
            } else j.file.delete();
            j.sent = err == null ? j.total : j.sent;
            j.msg = err == null ? "" : err;
            j.code = code;
            unmark(c, j.id);
            j.state = err == null ? "ok" : "err";
        }
        if (code != -1 && (err != null || lost)) {
            if (j.orphan || !front()) failedLoad(c, j.name, err != null ? err : "Halamannya sudah ditutup.");
        } else if (code != -1 && !front()) {
            note(c, j.name, ID_LOAD, android.R.drawable.stat_sys_download_done, "Selesai diunduh: " + j.name,
                    "Ketuk untuk melihatnya di aplikasi (" + mb(j.total) + " MB).");
        }
        kick();
        if (deliver) MAIN.post(SaveService::deliver);
    }

    static boolean front() {
        MainActivity m = MainActivity.self;
        return m != null && m.resumed;
    }

    /** halaman hilang (dimuat ulang / ditutup): unduhan tetap jalan, filenya dibuka lewat incoming() */
    private static void orphans(Context c) {
        synchronized (JOBS) {
            for (Job j : JOBS.values()) if (j.load) {
                j.orphan = true;
                // sudah terunduh tapi belum sempat diambil halaman: tetap ada di loadDir
                if (record(j.file).exists()) HOLDS.remove(j.id);
            }
        }
    }

    static void deliver() {
        MainActivity m = MainActivity.self;
        if (m != null && m.web != null)
            m.web.evaluateJavascript("(!window.__TABS||__TABS.count())&&window.__divaIncoming&&__divaIncoming()", null);
    }

    static Job job(String id) {
        synchronized (JOBS) {
            return JOBS.get(id);
        }
    }

    /** halaman sudah memegang isi file */
    static void loadTaken(Context c, String id) {
        if (!id.matches("u[0-9a-f]+")) return;
        synchronized (JOBS) {
            File f = new File(loadDir(c), id + ".bin");
            record(f).delete();
            f.delete();
        }
    }

    /** aplikasi tetap dijaga selama halaman membuka file unduhan */
    private static void opening(String id, String name) {
        Hold h = new Hold();
        h.name = name;
        h.open = true;
        synchronized (JOBS) {
            HOLDS.put(id, h);
        }
    }

    /** pengguna lanjut bekerja di tab itu: filenya nanti dibuka di tab lain */
    static void loadLater(String id) {
        Job j = job(id);
        if (j == null || !j.load) return;
        synchronized (JOBS) {
            j.orphan = true;
            if (record(j.file).exists()) HOLDS.remove(id);
        }
        if ("ok".equals(j.state)) MAIN.post(SaveService::deliver);
    }

    /** unduhan dibatalkan, atau tabnya ditutup pengguna */
    static void loadCancel(Context c, String id) {
        Job j = job(id);
        if (j == null || !j.load) return;
        j.dl.cancel();
        if (!"run".equals(j.state)) loadTaken(c, id);
        release(c, id, "");
    }

    static File loadDir(Context c) {
        File d = new File(c.getFilesDir(), "unduh");
        d.mkdirs();
        return d;
    }

    static File record(File bin) {
        return new File(bin.getPath().replaceAll("\\.bin$", ".json"));
    }

    /** unduhan selesai yang halamannya sudah tidak ada; diambil satu per satu. Catatannya dihapus dulu: file yang membuat
     *  aplikasi mati saat dibuka tidak dibuka berulang-ulang */
    static JSONObject nextLoad(Context c) {
        File[] l = loadDir(c).listFiles();
        if (l == null) return null;
        for (File r : l) {
            if (!r.getName().endsWith(".json")) continue;
            String id = r.getName().replaceAll("\\.json$", "");
            Job j = job(id);
            if (j != null && !j.orphan) continue;
            try (InputStream in = new FileInputStream(r)) {
                byte[] b = new byte[(int) r.length()];
                int n = in.read(b);
                JSONObject o = new JSONObject(new String(b, 0, Math.max(0, n), java.nio.charset.StandardCharsets.UTF_8));
                o.put("load", id);
                if (!r.delete()) continue;
                opening(id, o.optString("name"));
                up(c);
                return o;
            } catch (Exception e) {
                r.delete();
            }
        }
        return null;
    }

    /** aplikasi sudah dibuka: pemberitahuan "Selesai diunduh" tidak perlu lagi */
    static void seen(Context c) {
        try {
            for (android.service.notification.StatusBarNotification n : manager(c).getActiveNotifications())
                if (n.getId() == ID_LOAD) manager(c).cancel(n.getTag(), ID_LOAD);
        } catch (Exception ignored) {
        }
    }

    static String status(String id) {
        Job j;
        synchronized (JOBS) {
            j = JOBS.get(id);
        }
        if (j == null) return "";
        try {
            JSONObject o = new JSONObject();
            String st = j.state;
            o.put("s", st);
            o.put("sent", j.sent);
            o.put("total", j.total);
            o.put("wait", j.waiting);
            o.put("msg", j.msg);
            o.put("code", j.code);
            o.put("result", j.result);
            return o.toString();
        } catch (Exception e) {
            return "";
        }
    }

    // ---------- pekerjaan ----------

    private static Job add(Context c, String name, boolean drive, long total) {
        return add(c, new Job(), name, drive, total, "j");
    }

    private static Job add(Context c, Job j, String name, boolean drive, long total, String kind) {
        j.id = kind + UUID.randomUUID().toString().substring(0, 8);
        j.name = name;
        j.drive = drive;
        j.total = total;
        synchronized (JOBS) {
            // cukup simpan status beberapa pekerjaan terakhir
            while (JOBS.size() > 30) {
                String old = null;
                for (Job x : JOBS.values()) if (!"run".equals(x.state)) { old = x.id; break; }
                if (old == null) break;
                JOBS.remove(old);
            }
            JOBS.put(j.id, j);
        }
        mark(c, j.id, name);
        up(c);
        return j;
    }

    private static void finish(Context c, Job j, File spool, String err, int code) {
        spool.delete();
        j.code = code;
        if (err == null) {
            j.sent = j.total;
            note(c, j.name, ID_DONE, android.R.drawable.stat_sys_upload_done,
                    j.drive ? "Tersimpan di Google Drive" : "Tersimpan di perangkat", j.name + " (" + mb(j.total) + " MB)");
        } else {
            j.msg = err;
            failed(c, j.name, err);
        }
        unmark(c, j.id);
        j.state = err == null ? "ok" : "err";
        kick();
    }

    /** tulis ke file sementara di folder yang sama lalu ganti nama: file lama tetap utuh kalau gagal di tengah */
    private static void toFile(Job j, File spool, File dst) throws IOException {
        File part = new File(dst.getParentFile(), "." + dst.getName() + "." + j.id + ".part");
        try {
            try (InputStream in = new FileInputStream(spool); FileOutputStream out = new FileOutputStream(part)) {
                copy(j, in, out);
                out.getFD().sync();
            }
            if (part.length() != spool.length()) throw new IOException("ukuran file tidak cocok");
            if (part.renameTo(dst)) return;
        } catch (IOException e) {
            if (part.exists()) throw e; // tidak cukup ruang, dsb.
        } finally {
            part.delete();
        }
        try (InputStream in = new FileInputStream(spool); FileOutputStream out = new FileOutputStream(dst)) {
            copy(j, in, out);
            out.getFD().sync();
        }
    }

    private static void toUri(Context c, Job j, File spool, Uri uri) throws IOException {
        ContentResolver cr = c.getContentResolver();
        OutputStream o;
        try {
            o = cr.openOutputStream(uri, "wt");
        } catch (Exception e) {
            o = cr.openOutputStream(uri, "w");
        }
        if (o == null) throw new IOException("lokasi tidak bisa ditulis");
        try (InputStream in = new FileInputStream(spool); OutputStream out = o) {
            copy(j, in, out);
        }
    }

    private static void copy(Job j, InputStream in, OutputStream out) throws IOException {
        byte[] b = new byte[256 * 1024];
        long at = 0;
        int n;
        while ((n = in.read(b)) > 0) {
            out.write(b, 0, n);
            j.sent = at += n;
        }
        out.flush();
    }

    // ---------- file sementara & catatan simpanan yang belum selesai ----------

    static File spoolDir(Context c) {
        File d = new File(c.getFilesDir(), "simpan");
        d.mkdirs();
        return d;
    }

    private static void mark(Context c, String id, String name) {
        prefs(c).edit().putString(id, name).commit();
    }

    private static void unmark(Context c, String id) {
        prefs(c).edit().remove(id).commit();
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    static boolean idle() {
        synchronized (JOBS) {
            if (!HOLDS.isEmpty()) return false;
            for (Job j : JOBS.values()) if ("run".equals(j.state)) return false;
            return true;
        }
    }

    /** simpanan yang terputus karena aplikasi dihentikan paksa: beri tahu, lalu bersihkan sisanya */
    static void leftovers(Context c) {
        if (!idle()) return;
        SharedPreferences p = prefs(c);
        for (Map.Entry<String, ?> e : p.getAll().entrySet()) {
            String n = String.valueOf(e.getValue()), why = "Aplikasi dihentikan sebelum selesai.";
            if (e.getKey().startsWith("u")) failedLoad(c, n, why);
            else failed(c, n, why);
        }
        p.edit().clear().commit();
        File[] l = spoolDir(c).listFiles();
        if (l != null) for (File f : l) f.delete();
        // unduhan: simpan hanya yang lengkap dan belum sempat dibuka, paling lama sehari
        l = loadDir(c).listFiles();
        long day = System.currentTimeMillis() - 24 * 60 * 60 * 1000L;
        if (l != null) for (File f : l) {
            boolean rec = f.getName().endsWith(".json"), whole = rec ? new File(f.getPath().replaceAll("\\.json$", ".bin")).exists() : record(f).exists();
            if (!whole || f.lastModified() < day) f.delete();
        }
    }

    static boolean online(Context c) {
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getSystemService(CONNECTIVITY_SERVICE);
            NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
            return nc != null && nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) {
            return true;
        }
    }

    // ---------- layanan ----------

    private static void up(Context c) {
        try {
            c.startForegroundService(new Intent(c, SaveService.class));
        } catch (Exception e) {
            // Android menolak memulai layanan dari latar belakang: simpan tetap jalan selama aplikasi hidup
            kick();
        }
    }

    private static void kick() {
        MAIN.post(SaveService::tick);
    }

    /** perbarui notifikasi; berhenti kalau tidak ada simpanan lagi */
    private static void tick() {
        MAIN.removeCallbacks(TICK);
        ticking = false;
        SaveService s = self;
        if (s == null) return;
        long t = System.currentTimeMillis();
        String dead = null;
        boolean quiet = false;
        synchronized (JOBS) {
            for (Map.Entry<String, Hold> e : HOLDS.entrySet()) if (e.getValue().seen < t - (e.getValue().open ? OPEN_MS : HOLD_MS)) {
                dead = e.getKey();
                quiet = e.getValue().open;
            }
        }
        if (dead != null) release(s, dead, quiet ? "" : "Penyiapan file berhenti di tengah jalan.");
        if (idle()) {
            s.stopForeground(STOP_FOREGROUND_REMOVE);
            shown = "";
            s.free();
            s.stopSelfResult(s.startId);
            return;
        }
        Notification n = s.progress(false);
        if (n != null) manager(s).notify(ID_RUN, n);
        ticking = true;
        MAIN.postDelayed(TICK, 700);
    }

    private static final Runnable TICK = SaveService::tick;

    @Override
    public void onCreate() {
        super.onCreate();
        self = this;
        channels(this);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        startId = id;
        if (i == null) { // dihidupkan lagi oleh Android setelah aplikasi dihentikan
            leftovers(this);
            if (idle()) {
                stopSelf(id);
                return START_NOT_STICKY;
            }
        }
        try {
            Notification n = progress(true);
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID_RUN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            else startForeground(ID_RUN, n);
        } catch (Exception ignored) {
        }
        if (wake == null) {
            try {
                wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "divaskinsuit:simpan");
                wake.setReferenceCounted(false);
                wake.acquire(60 * 60 * 1000L);
            } catch (Exception ignored) {
            }
        }
        tick();
        return START_STICKY;
    }

    void free() {
        try {
            if (wake != null && wake.isHeld()) wake.release();
        } catch (Exception ignored) {
        }
        wake = null;
    }

    @Override
    public void onDestroy() {
        free();
        if (self == this) self = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }

    // ---------- notifikasi ----------

    static NotificationManager manager(Context c) {
        return (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
    }

    static void channels(Context c) {
        NotificationManager nm = manager(c);
        NotificationChannel a = new NotificationChannel(CH_RUN, "Proses simpan dan unduh", NotificationManager.IMPORTANCE_LOW);
        a.setDescription("Progres menyimpan file dan mengunduh dari Google Drive");
        a.setShowBadge(false);
        nm.createNotificationChannel(a);
        NotificationChannel b = new NotificationChannel(CH_DONE, "Hasil simpan dan unduh", NotificationManager.IMPORTANCE_DEFAULT);
        b.setDescription("Pemberitahuan saat file berhasil atau gagal disimpan atau diunduh");
        nm.createNotificationChannel(b);
    }

    static PendingIntent openApp(Context c) {
        Intent i = new Intent(c, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 7004, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static String mb(long b) {
        return String.format(new Locale("id", "ID"), "%.1f", b / 1048576.0);
    }

    /** null = tidak ada yang berubah sejak notifikasi terakhir */
    Notification progress(boolean force) {
        Job j = null;
        Hold h = null;
        int more = 0;
        synchronized (JOBS) {
            for (Job x : JOBS.values()) if ("run".equals(x.state)) {
                if (j == null) j = x;
                else more++;
            }
            for (Hold x : HOLDS.values()) if (h == null) h = x;
        }
        String title, text;
        int pct = -1;
        if (j != null) {
            title = (j.load ? "Mengunduh " : "Menyimpan ") + j.name;
            if (j.waiting) text = "Menunggu koneksi internet, dilanjutkan otomatis";
            else {
                if (j.total > 0) pct = (int) (j.sent * 100 / j.total);
                text = (j.load ? "Dari Google Drive · " : j.drive ? "Mengunggah ke Google Drive · " : "Menulis ke perangkat · ") + mb(j.sent) + (j.total > 0 ? " / " + mb(j.total) : "") + " MB";
                if (pct >= 100) {
                    pct = -1;
                    text = j.load ? "Menyelesaikan file…" : j.drive ? "Menunggu konfirmasi Google Drive…" : "Menyelesaikan file…";
                }
            }
            if (more > 0) text += " · " + more + " file lagi";
        } else if (h != null && h.open) {
            title = "Membuka " + h.name;
            text = "File sudah terunduh, sedang dibuka";
        } else {
            title = "Menyiapkan " + (h == null || h.name == null || h.name.isEmpty() ? "file" : h.name);
            text = h == null || h.text.isEmpty() ? "File sedang disiapkan untuk disimpan" : h.text;
            pct = h == null ? -1 : h.pct;
        }
        String key = title + "|" + text + "|" + pct;
        if (!force && key.equals(shown)) return null;
        shown = key;
        Notification.Builder b = new Notification.Builder(this, CH_RUN)
                .setSmallIcon((j != null ? j.load : h != null && h.open) ? android.R.drawable.stat_sys_download : android.R.drawable.stat_sys_upload)
                .setContentTitle(title)
                .setContentText(text)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_PROGRESS)
                .setProgress(100, Math.max(0, pct), pct < 0)
                .setContentIntent(openApp(this));
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    static void failed(Context c, String name, String msg) {
        note(c, name, ID_DONE, android.R.drawable.stat_notify_error, "Gagal menyimpan " + name, dot(msg) + " Buka aplikasi lalu simpan lagi.");
    }

    static void failedLoad(Context c, String name, String msg) {
        note(c, name, ID_DONE, android.R.drawable.stat_notify_error, "Gagal mengunduh " + name, dot(msg) + " Buka aplikasi lalu buka filenya lagi.");
    }

    private static String dot(String msg) {
        return msg.matches("(?s).*[.!?]\\s*") ? msg.trim() : msg + ".";
    }

    /** satu notifikasi per nama file, supaya simpan berulang tidak menumpuk */
    private static void note(Context c, String name, int id, int icon, String title, String text) {
        try {
            channels(c);
            Notification n = new Notification.Builder(c, CH_DONE)
                    .setSmallIcon(icon)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setStyle(new Notification.BigTextStyle().bigText(text))
                    .setAutoCancel(true)
                    .setShowWhen(true)
                    .setContentIntent(openApp(c))
                    .build();
            manager(c).notify(name, id, n);
        } catch (Exception ignored) {
        }
    }

    /** file siap tetapi lokasi simpannya harus dipilih pengguna, padahal aplikasi sedang di latar */
    static void askPlace(Context c, String name) {
        try {
            channels(c);
            String text = "Ketuk untuk memilih tempat menyimpan" + (name == null || name.isEmpty() ? "" : " " + name) + ".";
            manager(c).notify(ID_ASK, new Notification.Builder(c, CH_DONE)
                    .setSmallIcon(android.R.drawable.stat_sys_upload_done)
                    .setContentTitle("File siap disimpan")
                    .setContentText(text)
                    .setStyle(new Notification.BigTextStyle().bigText(text))
                    .setAutoCancel(true)
                    .setContentIntent(openApp(c))
                    .build());
        } catch (Exception ignored) {
        }
    }

    static void askDone(Context c) {
        try {
            manager(c).cancel(ID_ASK);
        } catch (Exception ignored) {
        }
    }
}
