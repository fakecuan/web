package com.fakecuan.makerworld;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Peramban MakerWorld di dalam aplikasi; unduhan 3MF ditangkap, tidak disimpan ke HP. */
public class MakerWorldActivity extends Activity {
    public static final String EXTRA_URL = "url";
    private static final long MAX_BYTES = 60L * 1024 * 1024;
    private static final String HOME = "https://makerworld.com/";

    private final Handler ui = new Handler(Looper.getMainLooper());
    private WebView web;
    private TextView status;
    private ProgressBar bar;
    private volatile boolean busy = false;
    private volatile String curUrl = HOME;
    private File blobFile;
    private OutputStream blobOut;
    private String blobName;
    private long blobSize;

    public static File outDir(Context c) {
        File d = new File(c.getCacheDir(), "makerworld");
        d.mkdirs();
        return d;
    }

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    // Kait JS: simpan Blob yang dibuat halaman, tunda revokeObjectURL, dan alihkan klik unduhan ke aplikasi.
    private static final String HOOK = "(function(){if(window.__mwcap)return;window.__mwcap=1;"
        + "var M=new Map(),oc=URL.createObjectURL,orv=URL.revokeObjectURL;"
        + "URL.createObjectURL=function(o){var u=oc.apply(URL,arguments);try{if(o instanceof Blob)M.set(u,o)}catch(e){}return u};"
        + "URL.revokeObjectURL=function(u){setTimeout(function(){M.delete(u);try{orv.call(URL,u)}catch(e){}},180000)};"
        + "function send(b,n){if(window.__mwsending)return;window.__mwsending=1;(async function(){try{MWCap.begin(b.size,n||'');var CH=1048576;"
        + "for(var i=0;i<b.size;i+=CH){var buf=new Uint8Array(await b.slice(i,i+CH).arrayBuffer()),s='';"
        + "for(var j=0;j<buf.length;j+=32768)s+=String.fromCharCode.apply(null,buf.subarray(j,j+32768));MWCap.chunk(btoa(s))}"
        + "MWCap.end()}catch(e){MWCap.fail(String(e&&e.message||e))}finally{window.__mwsending=0}})()}"
        + "window.__mwSendBlobUrl=function(u,n){var b=M.get(u);if(b){send(b,n);return}"
        + "fetch(u).then(function(r){return r.blob()}).then(function(b){send(b,n)}).catch(function(e){MWCap.fail('Unduhan tidak bisa dibaca: '+e)})};"
        + "function grab(a){var h=a.href||'',n=a.getAttribute('download')||'';"
        + "if(/^blob:/.test(h)){window.__mwSendBlobUrl(h,n);return true}"
        + "if(/^https?:/.test(h)&&a.hasAttribute('download')){MWCap.url(h,n);return true}return false}"
        + "var ck=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){try{if(grab(this))return}catch(e){}return ck.apply(this,arguments)};"
        + "document.addEventListener('click',function(ev){var t=ev.target,a=t&&t.closest?t.closest('a[download],a[href^=\"blob:\"]'):null;"
        + "if(a&&grab(a)){ev.preventDefault();ev.stopPropagation()}},true);"
        + "})();";

    private void hook() {
        if (web != null) web.evaluateJavascript(HOOK, null);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(8), dp(6), dp(8), dp(6));
        top.setBackgroundColor(Color.parseColor("#151229"));
        Button close = new Button(this);
        close.setText("✕ Tutup");
        close.setAllCaps(false);
        close.setOnClickListener(v -> cancel());
        top.addView(close);
        Button back = new Button(this);
        back.setText("‹ Kembali");
        back.setAllCaps(false);
        back.setOnClickListener(v -> { if (web.canGoBack()) web.goBack(); });
        top.addView(back);
        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        status.setTypeface(Typeface.DEFAULT_BOLD);
        status.setPadding(dp(8), 0, 0, 0);
        status.setText("Buka model, lalu tekan Download 3MF. File langsung masuk ke pesanan.");
        top.addView(status, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(top, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4)));

        web = new WebView(this);
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets s = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                v.setPadding(s.left, s.top, s.right, s.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(false);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(web, true);

        web.addJavascriptInterface(new Bridge(), "MWCap");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                String sc = req.getUrl().getScheme();
                return !("http".equals(sc) || "https".equals(sc));
            }
            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                curUrl = url;
                hook();
            }
            @Override
            public void onPageFinished(WebView view, String url) {
                curUrl = url;
                hook();
                CookieManager.getInstance().flush();
            }
            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                curUrl = url;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int p) {
                if (!busy) bar.setProgress(p >= 100 ? 0 : p);
                if (p >= 20) hook();
            }
        });
        web.setDownloadListener((url, ua, cd, mime, len) -> onDownload(url, ua, cd, mime));

        String start = getIntent().getStringExtra(EXTRA_URL);
        if (start == null || !(start.startsWith("https://makerworld.com") || start.startsWith("https://www.makerworld.com"))) start = HOME;
        web.loadUrl(start);
    }

    private void say(String t) { ui.post(() -> status.setText(t)); }

    private void onDownload(String url, String ua, String cd, String mime) {
        if (busy) { toast("Sedang mengambil file, tunggu sebentar…"); return; }
        if (url.startsWith("blob:")) {
            hook();
            web.evaluateJavascript("window.__mwSendBlobUrl(" + JSONObject.quote(url) + ",'')", null);
            return;
        }
        if (url.startsWith("data:")) {
            busy = true;
            say("Mengambil file…");
            final String u = url;
            new Thread(() -> {
                try {
                    int c = u.indexOf(',');
                    byte[] b = u.substring(0, c).contains(";base64") ? Base64.decode(u.substring(c + 1), Base64.DEFAULT) : Uri.decode(u.substring(c + 1)).getBytes(StandardCharsets.ISO_8859_1);
                    File f = new File(outDir(this), System.currentTimeMillis() + ".part");
                    try (FileOutputStream o = new FileOutputStream(f)) { o.write(b); }
                    ui.post(() -> handleFile(f, "model.3mf"));
                } catch (Exception e) { fail("Gagal mengambil file: " + e.getMessage()); }
            }).start();
            return;
        }
        if (!(url.startsWith("http://") || url.startsWith("https://"))) return;
        busy = true;
        final String name = URLUtil.guessFileName(url, cd, mime);
        final String agent = ua != null && !ua.isEmpty() ? ua : web.getSettings().getUserAgentString();
        final String ref = curUrl;
        say("Mengambil " + name + "…");
        new Thread(() -> {
            HttpURLConnection con = null;
            try {
                URL target = new URL(url);
                for (int hop = 0; hop < 6; hop++) {
                    con = (HttpURLConnection) target.openConnection();
                    con.setInstanceFollowRedirects(false);
                    con.setConnectTimeout(20000);
                    con.setReadTimeout(60000);
                    con.setRequestProperty("User-Agent", agent);
                    if (ref != null) con.setRequestProperty("Referer", ref);
                    String ck = CookieManager.getInstance().getCookie(target.toString());
                    if (ck != null) con.setRequestProperty("Cookie", ck);
                    int code = con.getResponseCode();
                    if (code >= 300 && code < 400 && con.getHeaderField("Location") != null) {
                        target = new URL(target, con.getHeaderField("Location"));
                        con.disconnect();
                        continue;
                    }
                    if (code != 200) throw new Exception("server menjawab " + code);
                    break;
                }
                long total = con.getContentLengthLong();
                if (total > MAX_BYTES) throw new Exception("file lebih dari 60 MB");
                String n2 = URLUtil.guessFileName(target.toString(), con.getHeaderField("Content-Disposition"), con.getContentType());
                final String fname = name.toLowerCase().endsWith(".3mf") ? name : n2;
                File f = new File(outDir(this), System.currentTimeMillis() + ".part");
                long got = 0;
                try (InputStream in = con.getInputStream(); FileOutputStream o = new FileOutputStream(f)) {
                    byte[] b = new byte[65536];
                    int r;
                    while ((r = in.read(b)) > 0) {
                        o.write(b, 0, r);
                        got += r;
                        if (got > MAX_BYTES) throw new Exception("file lebih dari 60 MB");
                        final long g = got;
                        if (total > 0) ui.post(() -> bar.setProgress((int) (g * 100 / total)));
                    }
                }
                ui.post(() -> handleFile(f, fname));
            } catch (Exception e) {
                fail("Gagal mengambil file: " + e.getMessage());
            } finally {
                if (con != null) con.disconnect();
            }
        }).start();
    }

    private void fail(String msg) {
        busy = false;
        ui.post(() -> { status.setText(msg); bar.setProgress(0); toast(msg); });
    }

    private void toast(String m) { ui.post(() -> Toast.makeText(this, m, Toast.LENGTH_LONG).show()); }

    /** File 3MF = arsip ZIP yang berisi 3D/3dmodel.model. */
    private static boolean is3mf(File f) {
        try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
            if (raf.length() < 30) return false;
            byte[] h = new byte[4];
            raf.readFully(h);
            if (!(h[0] == 'P' && h[1] == 'K' && h[2] == 3 && h[3] == 4)) return false;
            long n = Math.min(raf.length(), 512 * 1024);
            byte[] tail = new byte[(int) n];
            raf.seek(raf.length() - n);
            raf.readFully(tail);
            return new String(tail, StandardCharsets.ISO_8859_1).contains("3D/3dmodel.model");
        } catch (Exception e) {
            return false;
        }
    }

    private void handleFile(File f, String name) {
        if (name == null || name.trim().isEmpty() || name.equals("downloadfile.bin")) name = "model.3mf";
        name = name.replaceAll("[\\\\/:*?\"<>|]+", "_");
        if (!is3mf(f)) {
            f.delete();
            fail("Itu bukan file 3MF (" + name + "). Pilih Download 3MF di halaman model.");
            return;
        }
        if (!name.toLowerCase().endsWith(".3mf")) name = name.replaceAll("\\.[A-Za-z0-9]{1,5}$", "") + ".3mf";
        File dst = new File(outDir(this), System.currentTimeMillis() + "_" + name);
        if (!f.renameTo(dst)) dst = f;
        Intent d = new Intent();
        d.putExtra("path", dst.getAbsolutePath());
        d.putExtra("name", name);
        d.putExtra("size", dst.length());
        d.putExtra("page", curUrl);
        setResult(RESULT_OK, d);
        CookieManager.getInstance().flush();
        finish();
    }

    private void cancel() {
        setResult(RESULT_CANCELED);
        CookieManager.getInstance().flush();
        finish();
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else cancel();
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.stopLoading();
            web.setDownloadListener(null);
            ((ViewGroup) web.getParent()).removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /** Dipanggil dari kait JS untuk unduhan Blob atau tautan unduh. */
    private class Bridge {
        @JavascriptInterface
        public void begin(double size, String name) {
            try {
                if (busy) throw new Exception("sedang mengambil file lain");
                if (size > MAX_BYTES) throw new Exception("file lebih dari 60 MB");
                busy = true;
                blobName = name;
                blobSize = (long) size;
                blobFile = new File(outDir(MakerWorldActivity.this), System.currentTimeMillis() + ".part");
                blobOut = new FileOutputStream(blobFile);
                say("Mengambil file…");
            } catch (Exception e) {
                blobOut = null;
                fail("Gagal mengambil file: " + e.getMessage());
            }
        }

        @JavascriptInterface
        public void chunk(String b64) {
            try {
                if (blobOut == null) return;
                blobOut.write(Base64.decode(b64, Base64.DEFAULT));
                final long g = blobFile.length();
                if (blobSize > 0) ui.post(() -> bar.setProgress((int) Math.min(100, g * 100 / blobSize)));
            } catch (Exception e) {
                closeBlob();
                fail("Gagal mengambil file: " + e.getMessage());
            }
        }

        @JavascriptInterface
        public void end() {
            if (blobOut == null) return;
            closeBlob();
            final File f = blobFile;
            final String n = blobName;
            ui.post(() -> handleFile(f, n));
        }

        @JavascriptInterface
        public void fail(String msg) {
            closeBlob();
            MakerWorldActivity.this.fail(msg);
        }

        @JavascriptInterface
        public void url(String href, String name) {
            final String cd = name != null && !name.isEmpty() ? "attachment; filename=\"" + name.replace("\"", "") + "\"" : null;
            ui.post(() -> onDownload(href, null, cd, null));
        }

        private void closeBlob() {
            try { if (blobOut != null) blobOut.close(); } catch (Exception ignored) {}
            blobOut = null;
        }
    }
}
