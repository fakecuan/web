package com.fakecuan.divaskate;

import android.app.Activity;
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

/**
 * Aplikasi Android Diva Skate. Game tertanam di assets/game (bisa dibuka tanpa internet) dan
 * diperbarui secara hybrid dari https://fakecuan.github.io/web/racer/ lewat GameFiles.
 */
public class MainActivity extends Activity {
    static final String HOST = "fakecuan.github.io";
    static final String BASE = "https://fakecuan.github.io/web/racer/";

    WebView web;
    androidx.webkit.WebViewAssetLoader loader;
    Intent pending;
    long lastBack = 0;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0B2A6A);
        final android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(0xFF000000);
        root.addView(web, new android.widget.FrameLayout.LayoutParams(-1, -1));
        // Game digambar sampai tepi atas; jarak kamera depan hanya diberikan sekali (lihat LayarTepi)
        LayarTepi.pasang(root);
        setContentView(root);
        immersive();
        if (android.os.Build.VERSION.SDK_INT >= 33)
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::kembali);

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
        s.setUserAgentString(s.getUserAgentString() + " " + Pembaruan.UA + vc);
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
                if (Pembaruan.tautan(MainActivity.this, u)) return true;
                // link luar (WhatsApp, Instagram, dll.) dibuka di aplikasi lain
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { }
                return true;
            }
            @Override
            public void onPageFinished(WebView v, String url) { kirimNotifTap(); KabarIsi.layar(MainActivity.this); }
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
        pending = getIntent();
        Notif.channel(this);
        if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 11);
        NotifJob.schedule(this);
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

    /** Android 15 ke bawah. Mulai Android 16 fungsi ini tidak dipanggil lagi; di sana dipakai pendaftaran di onCreate. */
    @Override
    public void onBackPressed() { kembali(); }

    void kembali() {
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
    /** Dipanggil saat aplikasi dibuka dan setiap kali dibuka kembali: cek isi game dan APK, lalu kabari di menu utama. */
    @Override protected void onResume() {
        Notif.foreground = true; super.onResume(); web.onResume(); immersive();
        cekIsi();
        Pembaruan.mulai(this);
        KabarIsi.layar(this);
    }

    // ---------- isi game baru ----------

    /**
     * 0 = pemain di menu utama (atau halaman game tidak termuat); selain itu jendela pemberitahuan menunggu.
     * Keadaan game tidak bisa dibaca dari luar, jadi yang dilihat label versi #gameVer: game hanya menampilkannya di menu utama.
     */
    static final String SIBUK = "(function(){var d=document,v=d.getElementById('gameVer'),a=d.getElementById('app');"
        + "if(v)return v.style.display==='block'?0:1;return a?1:0})()";

    void cekIsi() { GameFiles.checkUpdate(getApplicationContext(), this::muatIsi); }

    /**
     * Isi baru sudah tersimpan. Game memuatnya sendiri saat pemain diam di menu utama, tetapi makin lama makin jarang mengecek.
     * Peristiwa ini membuatnya mengecek lagi sekarang. Saat balapan ditunggu sampai kembali ke menu.
     */
    void muatIsi() {
        if (isFinishing() || isDestroyed() || !Notif.foreground) return; // saat dibuka kembali, game mengecek sendiri
        web.evaluateJavascript(SIBUK + "?1:(document.dispatchEvent(new Event('visibilitychange')),0)", r -> {
            if ("1".equals(r)) web.postDelayed(this::muatIsi, 3000);
        });
    }

    // ---------- jendela pemberitahuan: satu saja, dan tidak pernah tinggal di atas balapan ----------

    android.app.AlertDialog jendela;

    boolean adaJendela() { return jendela != null && jendela.isShowing(); }

    /** tergusur dijalankan kalau game keburu keluar dari menu utama selagi jendelanya terbuka. */
    void jendela(android.app.AlertDialog.Builder b, Runnable tergusur) {
        try { jendela = b.show(); } catch (Exception e) { return; }
        jaga(jendela, tergusur, 0);
    }

    /** 1 = halaman sudah lengkap dan game tidak lagi di menu utama. Saat halaman dimuat ulang nilainya 0, jadi jendelanya tetap. */
    static final String TINGGAL = "(function(){var v=document.getElementById('gameVer');"
        + "return document.readyState==='complete'&&v&&v.style.display!=='block'?1:0})()";

    void jaga(android.app.AlertDialog d, Runnable tergusur, int kali) {
        web.postDelayed(() -> {
            if (isFinishing() || isDestroyed() || !d.isShowing()) return;
            web.evaluateJavascript(TINGGAL, r -> {
                if (!d.isShowing()) return;
                int n = "1".equals(r) ? kali + 1 : 0;
                if (n >= 3) { d.dismiss(); tergusur.run(); } else jaga(d, tergusur, n);
            });
        }, 1000);
    }
    @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }
    @Override protected void onDestroy() { if (adaJendela()) jendela.dismiss(); if (web != null) web.destroy(); super.onDestroy(); }
}
