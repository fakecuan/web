package com.fakecuan.divaskate;

import android.content.Context;
import android.webkit.WebResourceResponse;

import androidx.webkit.WebViewAssetLoader;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Game tertanam + pembaruan hybrid.
 * - Game bawaan ada di assets/game (ikut APK/AAB), jadi aplikasi bisa dibuka tanpa internet.
 * - Saat ada internet, versi terbaru dari GitHub Pages diunduh ke penyimpanan aplikasi dan dipakai
 *   sejak aplikasi dibuka berikutnya, hanya bila nomor versinya (GAME_VER) lebih baru dari bawaan.
 * - Yang diunduh hanya isi game (HTML/JS), bukan kode aplikasi Android.
 */
public class GameFiles {
    static final String HOST = "appassets.androidplatform.net";
    static final String START = "https://" + HOST + "/game/index.html";
    static final String REMOTE = "https://fakecuan.github.io/web/racer/index.html";

    /** Aturan ubahan sama dengan android-racer/game_bundle.py */
    static final String[][] RULES = {
        {"https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js", "vendor/supabase.js"},
        {"<link href=\"https://fonts.googleapis.com/css2?family=Exo+2:ital,wght@0,600;0,800;1,700;1,800;1,900&display=swap\" rel=\"stylesheet\">", "<link href=\"fonts/exo2.css\" rel=\"stylesheet\">"},
        {"<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">", ""},
        {"<link rel=manifest href=\"manifest.webmanifest\">", ""},
        {"<head>", "<head><script>try{if(window.DivaApp&&DivaApp.takeMigration){var m=DivaApp.takeMigration();if(m){m=JSON.parse(m);for(var k in m)if(localStorage.getItem(k)===null)localStorage.setItem(k,m[k])}}if(!localStorage.getItem(\"skate_session\")&&window.DivaApp&&DivaApp.savedSession){var s=DivaApp.savedSession();if(s)localStorage.setItem(\"skate_session\",s)}}catch(e){}</script>"},
    };

    /**
     * Sekali saja: ambil localStorage dari alamat lama (fakecuan.github.io, dipakai aplikasi versi lama)
     * lewat WebView tersembunyi, lalu disimpan agar game tertanam bisa memakainya. Selesai -> callback.
     */
    static void migrateOld(final android.app.Activity a, final Runnable done) {
        final android.content.SharedPreferences p = a.getSharedPreferences("migrasi", 0);
        if (p.getBoolean("checked", false)) { done.run(); return; }
        final android.webkit.WebView w = new android.webkit.WebView(a);
        w.getSettings().setJavaScriptEnabled(true);
        w.getSettings().setDomStorageEnabled(true);
        final boolean[] fin = {false};
        final Runnable finish = () -> { if (fin[0]) return; fin[0] = true; try { w.destroy(); } catch (Exception e) { } done.run(); };
        w.setWebViewClient(new android.webkit.WebViewClient() {
            @Override public void onPageFinished(android.webkit.WebView v, String url) {
                v.evaluateJavascript("(function(){try{var o={};for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);o[k]=localStorage.getItem(k)}return JSON.stringify(o)}catch(e){return ''}})()", res -> {
                    try {
                        String js = res == null ? "" : new org.json.JSONArray("[" + res + "]").getString(0);
                        if (js.length() > 2) p.edit().putString("data", js).apply();
                        p.edit().putBoolean("checked", true).apply();
                    } catch (Exception e) { }
                    finish.run();
                });
            }
            @Override public void onReceivedError(android.webkit.WebView v, android.webkit.WebResourceRequest r, android.webkit.WebResourceError e) {
                if (r.isForMainFrame()) finish.run(); // tanpa internet: coba lagi lain kali
            }
        });
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(finish, 6000);
        w.loadUrl("https://fakecuan.github.io/web/racer/privacy.html");
    }

    static File ota(Context c) { return new File(c.getFilesDir(), "game_ota/index.html"); }

    static String version(String html) {
        if (html == null) return null;
        Matcher m = Pattern.compile("GAME_VER='([0-9.]+)'").matcher(html);
        return m.find() ? m.group(1) : null;
    }

    /** true bila a lebih baru dari b (bandingkan per bagian angka) */
    static boolean newer(String a, String b) {
        if (a == null) return false;
        if (b == null) return true;
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int p = i < x.length ? parse(x[i]) : 0, q = i < y.length ? parse(y[i]) : 0;
            if (p != q) return p > q;
        }
        return false;
    }
    static int parse(String s) { try { return Integer.parseInt(s); } catch (Exception e) { return 0; } }

    static String transform(String s) {
        for (String[] r : RULES) {
            int i = s.indexOf(r[0]);
            if (i >= 0) s = s.substring(0, i) + r[1] + s.substring(i + r[0].length());
        }
        return s;
    }

    static String read(InputStream in) throws Exception {
        try (InputStream is = in) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] buf = new byte[65536]; int n;
            while ((n = is.read(buf)) > 0) o.write(buf, 0, n);
            return o.toString("UTF-8");
        }
    }

    static volatile String bawaan;
    static String bundledVersion(Context c) {
        if (bawaan == null) try { bawaan = version(read(c.getAssets().open("game/index.html"))); } catch (Exception e) { }
        return bawaan;
    }

    /** Versi yang terbuka kalau game dimuat sekarang: unduhan bila lebih baru, kalau tidak bawaan. */
    static String versiAktif(Context c) {
        String v = bundledVersion(c), o = null;
        File f = ota(c);
        if (f.exists()) try { o = version(read(new FileInputStream(f))); } catch (Exception e) { }
        return newer(o, v) ? o : v;
    }

    static String isiAktif(Context c) {
        try {
            File f = ota(c);
            if (f.exists()) { String s = read(new FileInputStream(f)); if (newer(version(s), bundledVersion(c))) return s; }
            return read(c.getAssets().open("game/index.html"));
        } catch (Exception e) { return ""; }
    }

    /** Kabar satu versi isi game: nomor, lalu judul dan teks dari catatan versi (NEWS_BUILTIN) di dalam game. */
    static final class Isi {
        final String ver;
        String judul = "", teks = "";
        Isi(String v) { ver = v; }
    }

    static Isi berita(String html, String v) {
        Isi i = new Isi(v);
        int n = html.indexOf("NEWS_BUILTIN=[");
        if (n < 0) return i;
        Matcher m = Pattern.compile("t:'v" + Pattern.quote(v) + ":((?:[^'\\\\]|\\\\.){1,200})',b:'((?:[^'\\\\]|\\\\.){0,3000})'")
            .matcher(html.substring(n, Math.min(html.length(), n + 20000)));
        if (m.find()) { i.judul = bersih(m.group(1), 80); i.teks = bersih(m.group(2), 320); }
        return i;
    }
    static String bersih(String s, int maks) {
        s = s.replaceAll("\\\\(.)", "$1").replaceAll("<[^>]*>", " ").replaceAll("\\s+", " ").trim();
        if (s.length() <= maks) return s;
        int k = s.lastIndexOf(' ', maks);
        return s.substring(0, k > maks / 2 ? k : maks) + "…";
    }

    /** Pemuat aset: game/index.html memakai versi unduhan bila lebih baru; file lain dari assets/game */
    static WebViewAssetLoader loader(final Context c) {
        final WebViewAssetLoader.AssetsPathHandler assets = new WebViewAssetLoader.AssetsPathHandler(c);
        final String bundled = bundledVersion(c);
        return new WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/game/", path -> {
                if (path.equals("index.html") || path.isEmpty()) {
                    File f = ota(c);
                    if (f.exists()) {
                        try {
                            String html = read(new FileInputStream(f));
                            if (newer(version(html), bundled)) {
                                WebResourceResponse r = new WebResourceResponse("text/html", "utf-8",
                                    new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
                                return r;
                            }
                        } catch (Exception e) { /* pakai bawaan */ }
                    }
                }
                return assets.handle("game/" + (path.isEmpty() ? "index.html" : path));
            })
            .build();
    }

    static long terakhir;

    /**
     * Cek versi terbaru di GitHub Pages (latar belakang), saat aplikasi dibuka, dibuka kembali, atau diminta game.
     * baru dipanggil di thread utama setelah versi yang lebih baru selesai disimpan.
     */
    static synchronized void checkUpdate(final Context c, final Runnable baru) {
        long now = android.os.SystemClock.elapsedRealtime();
        if (terakhir != 0 && now - terakhir < 10000) return;
        terakhir = now;
        new Thread(() -> {
            if (cek(c, false) != null) new android.os.Handler(android.os.Looper.getMainLooper()).post(baru);
        }, "cek-isi").start();
    }

    /**
     * Isi yang lebih baru dari versi aktif, atau null (sudah terbaru / tidak ada internet). Jalankan di thread latar.
     * Biasa: isinya diunduh dan disimpan. hemat: hanya ujung berkas yang dibaca untuk tahu nomor versinya, tidak disimpan.
     * ETag dari jawaban terakhir dikirim balik, jadi selama belum ada yang baru server hanya menjawab "tidak berubah".
     */
    static Isi cek(Context c, boolean hemat) {
        synchronized (KUNCI) {
            HttpURLConnection h = null;
            try {
                android.content.SharedPreferences p = c.getSharedPreferences("isi_game", 0);
                String cur = versiAktif(c);
                KabarIsi.patokan(c, cur);
                String tag = newer(p.getString("ver", "0"), cur) ? "" : p.getString("etag", ""), ujung = p.getString("etag_ujung", "");
                if (hemat && !ujung.isEmpty()) tag = tag.isEmpty() ? ujung : tag + ", " + ujung;
                h = (HttpURLConnection) new URL(REMOTE + "?t=" + System.currentTimeMillis()).openConnection();
                h.setConnectTimeout(8000); h.setReadTimeout(20000);
                h.setUseCaches(false);
                h.setRequestProperty("Cache-Control", "no-cache");
                if (!tag.isEmpty()) h.setRequestProperty("If-None-Match", tag);
                if (hemat) { h.setRequestProperty("Accept-Encoding", "identity"); h.setRequestProperty("Range", "bytes=-1200000"); }
                int kode = h.getResponseCode();
                if (kode != (hemat ? 206 : 200)) return null;
                String html = read(h.getInputStream()), v = version(html), e = h.getHeaderField("ETag");
                if (e == null) e = "";
                // halaman harus lengkap dan memang game Diva Skate
                if (v == null || html.length() < 200000 || !html.contains("</html>")) return null;
                if (hemat) {
                    p.edit().putString("etag_ujung", e).apply();
                    return newer(v, cur) ? berita(html, v) : null;
                }
                if (newer(v, cur)) {
                    File f = ota(c), dir = f.getParentFile(); if (!dir.exists()) dir.mkdirs();
                    File tmp = new File(dir, "index.tmp");
                    try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(transform(html).getBytes(StandardCharsets.UTF_8)); }
                    if (!tmp.renameTo(f)) { f.delete(); if (!tmp.renameTo(f)) return null; }
                }
                p.edit().putString("etag", e).putString("ver", v).apply();
                return newer(v, cur) ? berita(html, v) : null;
            } catch (Exception e) {
                return null; // tanpa internet: tetap pakai versi yang ada
            } finally { if (h != null) h.disconnect(); }
        }
    }
    static final Object KUNCI = new Object();
}
