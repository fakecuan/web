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

    static String bundledVersion(Context c) {
        try { return version(read(c.getAssets().open("game/index.html"))); } catch (Exception e) { return null; }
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

    /** Cek versi terbaru di GitHub Pages (latar belakang). Dipakai saat aplikasi dibuka berikutnya. */
    static void checkUpdate(final Context c) {
        new Thread(() -> {
            HttpURLConnection h = null;
            try {
                h = (HttpURLConnection) new URL(REMOTE + "?t=" + System.currentTimeMillis()).openConnection();
                h.setConnectTimeout(8000); h.setReadTimeout(20000);
                h.setRequestProperty("Cache-Control", "no-cache");
                if (h.getResponseCode() != 200) return;
                String html = read(h.getInputStream());
                String v = version(html);
                // halaman harus lengkap dan memang game Diva Skate
                if (v == null || html.length() < 200000 || !html.contains("</html>")) return;
                String cur = bundledVersion(c);
                File f = ota(c);
                if (f.exists()) { try { String o = version(read(new FileInputStream(f))); if (newer(o, cur)) cur = o; } catch (Exception e) { } }
                if (!newer(v, cur)) return;
                File dir = f.getParentFile(); if (!dir.exists()) dir.mkdirs();
                File tmp = new File(dir, "index.tmp");
                try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(transform(html).getBytes(StandardCharsets.UTF_8)); }
                if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f); }
            } catch (Exception e) {
                // tanpa internet: tetap pakai versi yang ada
            } finally { if (h != null) h.disconnect(); }
        }).start();
    }
}
