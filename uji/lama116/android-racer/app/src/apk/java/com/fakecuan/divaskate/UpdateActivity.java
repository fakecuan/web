package com.fakecuan.divaskate;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Perbarui dari dalam aplikasi: unduh APK terbaru, periksa, lalu buka layar pasang Android.
 * Pemasangan selalu dikonfirmasi pengguna di layar Android itu.
 */
public class UpdateActivity extends Activity {
    static final long MAX = 80L * 1024 * 1024;
    static UpdateActivity self;

    /** pesan yang ditampilkan apa adanya */
    static class Stop extends Exception {
        final boolean browser;

        Stop(String m, boolean browser) {
            super(m);
            this.browser = browser;
        }
    }

    TextView msg;
    ProgressBar bar;
    Button main;
    boolean busy, front, askedPermission;
    volatile boolean gone;
    Intent confirm;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        self = this;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        int p = dp(28), ac = Color.rgb(232, 48, 42);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(p, p, p, p);
        root.setBackgroundColor(Color.rgb(11, 42, 106));
        TextView title = new TextView(this);
        title.setText("Perbarui Diva Skate");
        title.setTextColor(Color.WHITE);
        title.setTextSize(22);
        title.setGravity(Gravity.CENTER);
        root.addView(title);
        msg = new TextView(this);
        msg.setTextColor(Color.rgb(205, 216, 240));
        msg.setTextSize(15);
        msg.setGravity(Gravity.CENTER);
        msg.setPadding(0, dp(14), 0, dp(14));
        root.addView(msg);
        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(1000);
        bar.setProgressTintList(ColorStateList.valueOf(ac));
        bar.setIndeterminateTintList(ColorStateList.valueOf(ac));
        root.addView(bar, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(10)));
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER);
        row.setPadding(0, dp(18), 0, 0);
        Button close = new Button(this);
        close.setText("Tutup");
        close.setAllCaps(false);
        close.setOnClickListener(v -> finish());
        row.addView(close);
        main = new Button(this);
        main.setAllCaps(false);
        main.setTextColor(Color.WHITE);
        main.setBackgroundTintList(ColorStateList.valueOf(ac));
        row.addView(main);
        root.addView(row);
        setContentView(root);
        UpdateCheck.unnote(this);
        start();
    }

    int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onResume() {
        super.onResume();
        front = true;
        if (askedPermission) {
            askedPermission = false;
            start();
        } else if (confirm != null) openConfirm();
    }

    @Override
    protected void onPause() {
        front = false;
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        gone = true;
        if (self == this) self = null;
        super.onDestroy();
    }

    void show(String text, int pct, String button, View.OnClickListener onMain) {
        runOnUiThread(() -> {
            msg.setText(text);
            bar.setVisibility(pct == NONE ? View.GONE : View.VISIBLE);
            bar.setIndeterminate(pct == WAIT);
            if (pct >= 0) bar.setProgress(pct);
            main.setVisibility(button == null ? View.GONE : View.VISIBLE);
            if (button != null) {
                main.setText(button);
                main.setOnClickListener(onMain);
            }
        });
    }

    static final int NONE = -2, WAIT = -1;

    void start() {
        if (busy) return;
        if (!getPackageManager().canRequestPackageInstalls()) {
            show("Supaya versi baru bisa dipasang dari sini, Android minta izin \"Instal aplikasi tak dikenal\" untuk aplikasi ini. "
                    + "Nyalakan izinnya, lalu tekan kembali. Cukup sekali saja.", NONE, "Buka pengaturan", v -> permission());
            return;
        }
        busy = true;
        show("Mengunduh versi baru…", WAIT, null, null);
        new Thread(this::work, "update").start();
    }

    void permission() {
        askedPermission = true;
        try {
            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
        } catch (Exception e) {
            askedPermission = false;
            fail("Pengaturan izinnya tidak bisa dibuka di HP ini.", true);
        }
    }

    void fail(String why, boolean browser) {
        runOnUiThread(() -> {
            busy = false;
            if (browser) show(why + "\n\nAPK tetap bisa diunduh lewat browser.", NONE, "Unduh di browser", v -> {
                UpdateCheck.browser(this);
                finish();
            });
            else show(why, NONE, "Coba lagi", v -> start());
        });
    }

    // ---------- pekerjaan (thread latar) ----------

    void work() {
        try {
            UpdateCheck.Info i;
            try {
                i = UpdateCheck.latest();
            } catch (Exception e) {
                throw new Stop("Versi baru belum bisa diunduh. Periksa koneksi internet, lalu coba lagi.", false);
            }
            if (i.code <= UpdateCheck.code(this)) {
                runOnUiThread(() -> {
                    busy = false;
                    show("Aplikasi sudah versi terbaru (" + UpdateCheck.name(this) + ").", NONE, null, null);
                });
                return;
            }
            File f = new File(getCacheDir(), "update.apk");
            if (f.length() != i.size || !i.sha.equalsIgnoreCase(sha(f))) download(i, f);
            verify(i, f);
            if (gone) return;
            install(f);
        } catch (Stop e) {
            fail(e.getMessage(), e.browser);
        } catch (Exception e) {
            fail("Update gagal (" + e.getMessage() + ").", true);
        }
    }

    void download(UpdateCheck.Info i, File f) throws Exception {
        if (i.size <= 0 || i.size > MAX) throw new Stop("Ukuran file versi baru tidak wajar.", false);
        try {
            HttpURLConnection h = UpdateCheck.open(UpdateCheck.APK);
            try (InputStream in = h.getInputStream(); OutputStream out = new FileOutputStream(f)) {
                byte[] b = new byte[65536];
                long at = 0, last = 0;
                int n;
                while ((n = in.read(b)) > 0) {
                    out.write(b, 0, n);
                    at += n;
                    if (at > i.size) break;
                    if (System.currentTimeMillis() - last > 150) {
                        last = System.currentTimeMillis();
                        show("Mengunduh versi " + i.name + "… " + mb(at) + " dari " + mb(i.size) + " MB",
                                (int) (at * 1000 / i.size), null, null);
                    }
                }
            } finally {
                h.disconnect();
            }
        } catch (Exception e) {
            f.delete();
            throw new Stop("Unduhan terputus. Periksa koneksi internet, lalu coba lagi.", false);
        }
    }

    /** file harus utuh, aplikasi yang sama, versi lebih baru, dan ditandatangani kunci yang sama */
    void verify(UpdateCheck.Info i, File f) throws Exception {
        String bad = null;
        if (f.length() != i.size || !i.sha.equalsIgnoreCase(sha(f))) bad = "File yang terunduh tidak utuh.";
        else {
            PackageManager pm = getPackageManager();
            int fl = PackageManager.GET_SIGNATURES | (Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : 0);
            PackageInfo p = pm.getPackageArchiveInfo(f.getPath(), fl);
            if (p == null || !getPackageName().equals(p.packageName)) bad = "File yang terunduh bukan aplikasi ini.";
            else if (p.versionCode <= UpdateCheck.code(this)) bad = "File yang terunduh bukan versi yang lebih baru.";
            else if (!signers(p).isEmpty() && !signers(p).equals(signers(pm.getPackageInfo(getPackageName(), fl))))
                bad = "Tanda tangan versi baru tidak cocok dengan aplikasi yang terpasang, jadi tidak dipasang.";
        }
        if (bad == null) return;
        f.delete();
        throw new Stop(bad, false);
    }

    /** kosong = tidak terbaca di Android ini; pemasang Android tetap memeriksanya sendiri */
    static Set<Signature> signers(PackageInfo p) {
        Signature[] s = Build.VERSION.SDK_INT >= 28 && p.signingInfo != null ? p.signingInfo.getApkContentsSigners() : p.signatures;
        return new HashSet<>(Arrays.asList(s == null ? new Signature[0] : s));
    }

    static String sha(File f) throws Exception {
        if (!f.exists()) return "";
        MessageDigest d = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) {
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) d.update(b, 0, n);
        }
        StringBuilder s = new StringBuilder();
        for (byte x : d.digest()) s.append(String.format("%02x", x));
        return s.toString();
    }

    static String mb(long b) {
        return String.format(Locale.US, "%.1f", b / 1048576.0).replace('.', ',');
    }

    void install(File f) throws Exception {
        show("Menyiapkan pemasangan…", WAIT, null, null);
        PackageInstaller pi = getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo x : pi.getMySessions()) try {
            pi.abandonSession(x.getSessionId()); // sisa percobaan sebelumnya
        } catch (Exception ignored) {
        }
        PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        sp.setAppPackageName(getPackageName());
        sp.setSize(f.length());
        int id = pi.createSession(sp);
        try (PackageInstaller.Session s = pi.openSession(id)) {
            try (InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("app.apk", 0, f.length())) {
                byte[] b = new byte[65536];
                int n;
                while ((n = in.read(b)) > 0) out.write(b, 0, n);
                s.fsync(out);
            }
            getSharedPreferences(UpdateCheck.PREFS, MODE_PRIVATE).edit().putBoolean("memasang", true).commit();
            PendingIntent p = PendingIntent.getBroadcast(this, 9305,
                    new Intent(this, UpdateReceiver.class).setAction(UpdateReceiver.STATUS),
                    PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
            s.commit(p.getIntentSender());
        } catch (Exception e) {
            try {
                pi.abandonSession(id);
            } catch (Exception ignored) {
            }
            throw e;
        }
    }

    // ---------- kabar dari pemasang Android (thread utama) ----------

    void onStatus(int s, Intent i) {
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
            show("Tekan Perbarui atau Instal di layar Android untuk menyelesaikan. Aplikasi akan tertutup sebentar, lalu buka lagi.",
                    NONE, null, null);
            if (front) openConfirm();
            return;
        }
        getSharedPreferences(UpdateCheck.PREFS, MODE_PRIVATE).edit().putBoolean("memasang", false).commit();
        confirm = null;
        if (s == PackageInstaller.STATUS_FAILURE_ABORTED) fail("Pemasangan dibatalkan. Versi lama tetap terpasang.", false);
        else {
            String m = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            fail("Android menolak memasang versi baru" + (m == null ? "" : " (" + m + ")") + ".", true);
        }
    }

    void openConfirm() {
        Intent c = confirm;
        confirm = null;
        if (c == null) return;
        try {
            startActivity(c);
        } catch (Exception e) {
            fail("Layar pemasangan Android tidak bisa dibuka.", true);
        }
    }
}
