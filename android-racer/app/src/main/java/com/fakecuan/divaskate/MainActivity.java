package com.fakecuan.divaskate;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Aplikasi Android Diva Skate. Game tertanam di assets/game (bisa dibuka tanpa internet) dan
 * diperbarui secara hybrid dari https://fakecuan.github.io/web/racer/ lewat GameFiles.
 */
public class MainActivity extends Activity {
    static final String HOST = "fakecuan.github.io";
    static final String BASE = "https://fakecuan.github.io/web/racer/";
    static final String REL_API = "https://api.github.com/repos/fakecuan/web/releases/tags/diva-skate-latest";
    static final String APK_URL = "https://github.com/fakecuan/web/releases/download/diva-skate-latest/DivaSkate.apk";

    WebView web;
    androidx.webkit.WebViewAssetLoader loader;
    Intent pending;
    long lastBack = 0;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (!getResources().getBoolean(R.bool.play_build)) com.fakecuan.updatecheck.UpdateCheck.run(this);
        else if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            try { requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 9303); } catch (Exception e) { }
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0B2A6A);
        final android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(0xFF000000);
        root.addView(web, new android.widget.FrameLayout.LayoutParams(-1, -1));
        // Android 15+ memaksa tampilan sampai tepi layar: beri jarak sebesar poni kamera supaya game tidak tertutup
        root.setOnApplyWindowInsetsListener((v, in) -> {
            int t = 0, bt = 0, l = 0, r = 0;
            if (android.os.Build.VERSION.SDK_INT >= 28 && in.getDisplayCutout() != null) {
                android.view.DisplayCutout c = in.getDisplayCutout();
                t = c.getSafeInsetTop(); bt = c.getSafeInsetBottom(); l = c.getSafeInsetLeft(); r = c.getSafeInsetRight();
            }
            v.setPadding(l, t, r, bt);
            return in;
        });
        setContentView(root);
        immersive();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        int vc = 1; try { vc = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { }
        s.setUserAgentString(s.getUserAgentString() + " DivaSkateApp/" + vc);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);

        loader = GameFiles.loader(this);
        web.addJavascriptInterface(new Bridge(this), "DivaApp");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return loader.shouldInterceptRequest(r.getUrl());
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (GameFiles.HOST.equals(u.getHost())) return false;
                // link luar (WhatsApp, Instagram, dll.) dibuka di aplikasi lain
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { }
                return true;
            }
            @Override
            public void onPageFinished(WebView v, String url) { kirimNotifTap(); }
            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) {
                    v.loadData("<html><body style='margin:0;background:#0b2a6a;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center'>"
                        + "<div><h2>Tidak ada koneksi internet</h2><p>Sambungkan internet lalu tap tombol di bawah.</p>"
 + "<button onclick=\"location.href='" + GameFiles.START + "'\" style='font-size:18px;padding:12px 26px;border:0;border-radius:24px;background:#e8302a;color:#fff'>COBA LAGI</button></div></body></html>",
                        "text/html", "utf-8");
                }
            }
        });
        if (b != null) web.restoreState(b); else GameFiles.migrateOld(this, () -> web.loadUrl(GameFiles.START));
        GameFiles.checkUpdate(this);
        pending = getIntent();
        cekUpdate();
        Notif.channel(this);
        if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 11);
        NotifJob.schedule(this);
    }

    /** Cek versi APK terbaru di GitHub Releases; kalau lebih baru, tawarkan update. */
    void cekUpdate() {
        new Thread(() -> {
            try {
                @SuppressWarnings("deprecation") int mine = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
                HttpURLConnection c = (HttpURLConnection) new URL(REL_API).openConnection();
                c.setConnectTimeout(8000); c.setReadTimeout(8000);
                c.setRequestProperty("Accept", "application/vnd.github+json");
                if (c.getResponseCode() != 200) return;
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream()))) { String l; while ((l = r.readLine()) != null) sb.append(l); }
                Matcher m = Pattern.compile("\"name\"\\s*:\\s*\"Diva Skate APK 1\\.(\\d+)\"").matcher(sb);
                if (!m.find()) return;
                int latest = Integer.parseInt(m.group(1));
                if (latest <= mine) return;
                runOnUiThread(() -> {
                    if (isFinishing()) return;
                    new AlertDialog.Builder(this)
                        .setTitle("Versi baru tersedia")
                        .setMessage("Aplikasi Diva Skate versi 1." + latest + " sudah ada (kamu memakai 1." + mine + "). Unduh lalu pasang di atas versi lama, data tidak hilang.")
                        .setPositiveButton("UPDATE", (d, w) -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(APK_URL))); } catch (Exception e) { } })
                        .setNegativeButton("NANTI", null)
                        .show();
                });
            } catch (Exception e) { }
        }).start();
    }

    void googleSignIn(final String clientId) {
        runOnUiThread(() -> {
            try {
                com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption opt =
                    new com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption.Builder(clientId).build();
                androidx.credentials.GetCredentialRequest req =
                    new androidx.credentials.GetCredentialRequest.Builder().addCredentialOption(opt).build();
                androidx.credentials.CredentialManager cm = androidx.credentials.CredentialManager.create(this);
                java.util.concurrent.Executor ex = r -> runOnUiThread(r);
                cm.getCredentialAsync(this, req, new android.os.CancellationSignal(), ex,
                    new androidx.credentials.CredentialManagerCallback<androidx.credentials.GetCredentialResponse, androidx.credentials.exceptions.GetCredentialException>() {
                        @Override public void onResult(androidx.credentials.GetCredentialResponse res) {
                            androidx.credentials.Credential c = res.getCredential();
                            if (c instanceof androidx.credentials.CustomCredential
                                && com.google.android.libraries.identity.googleid.GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) {
                                try {
                                    String tok = com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
                                        .createFrom(((androidx.credentials.CustomCredential) c).getData()).getIdToken();
                                    googleResult(tok, "");
                                } catch (Exception e) { googleResult("", "parse"); }
                            } else googleResult("", "type");
                        }
                        @Override public void onError(androidx.credentials.exceptions.GetCredentialException e) {
                            googleResult("", e instanceof androidx.credentials.exceptions.GetCredentialCancellationException ? "cancel" : String.valueOf(e.getType()));
                        }
                    });
            } catch (Throwable t) { googleResult("", "init"); }
        });
    }

    void googleResult(String tok, String err) {
        runOnUiThread(() -> web.evaluateJavascript("window.__divaGoogleResult&&window.__divaGoogleResult("
            + org.json.JSONObject.quote(tok) + "," + org.json.JSONObject.quote(err) + ")", null));
    }

    void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override
    public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) immersive(); }

    @Override
    public void onBackPressed() {
        // biarkan game menangani tombol kembali (tutup pop up / kembali ke menu sebelumnya)
        web.evaluateJavascript("(window.__divaBack&&window.__divaBack())?1:0", res -> {
            if ("1".equals(res)) return;
            long now = System.currentTimeMillis();
            if (now - lastBack < 2000) { finish(); return; }
            lastBack = now;
            Toast.makeText(this, "Tekan kembali sekali lagi untuk keluar", Toast.LENGTH_SHORT).show();
        });
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); pending = i; kirimNotifTap(); }

    /** Notifikasi ditap: buka chat / daftar notifikasi di game. */
    void kirimNotifTap() {
        if (pending == null || web == null) return;
        String kind = pending.getStringExtra("nkind"), sender = pending.getStringExtra("nsender");
        if (kind == null && sender == null) { pending = null; return; }
        pending = null;
        String k = kind == null ? "" : kind.replace("'", ""), s = sender == null ? "" : sender.replace("'", "");
        web.evaluateJavascript("window.__divaOpenNotif&&window.__divaOpenNotif('" + k + "','" + s + "')", null);
    }

    @Override protected void onPause() { Notif.foreground = false; super.onPause(); web.onPause(); web.evaluateJavascript("window.dispatchEvent(new Event('blur'))", null); }
    @Override protected void onResume() { Notif.foreground = true; super.onResume(); web.onResume(); immersive(); }
    @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }
    @Override protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }
}
