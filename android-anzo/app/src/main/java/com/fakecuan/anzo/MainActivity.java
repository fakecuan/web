package com.fakecuan.anzo;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Pembungkus Android untuk https://fakecuan.github.io/web/anzo/ (ANZO Studio Revisi).
 * Tanpa password. Jembatan "AnzoApp": buka & timpa file PDF, clipboard gambar,
 * bagikan ke ChatGPT, login Google Drive lewat browser.
 */
public class MainActivity extends Activity {
    static final String HOST = "fakecuan.github.io";
    static final String BASE = "https://fakecuan.github.io/web/anzo/";
    static final String FILE_PREFIX = "/__anzo/f/";
    static final int RC_CHOOSER = 11, RC_OPEN = 12, RC_SAVE = 13;

    WebView web;
    ValueCallback<Uri[]> chooserCb;
    String pickReq;
    String authPending;
    String incomingToken;

    static class Target {
        Uri uri;
        File file;
        String name;
        String mime;
        OutputStream out;
    }

    final Map<String, Target> targets = new HashMap<>();

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        com.fakecuan.updatecheck.UpdateCheck.run(this);
        web = new WebView(this);
        setContentView(web);
        WebView.setWebContentsDebuggingEnabled(true);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setUserAgentString(s.getUserAgentString() + " AnzoStudioApp/" + versionName());

        web.addJavascriptInterface(new Bridge(), "AnzoApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, ua, cd, mime, len) ->
                js("window.toast&&toast('Pakai tombol Simpan di aplikasi')"));

        handleIntent(getIntent());
        loadApp();
    }

    String versionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "1";
        }
    }

    boolean online() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
            return nc != null && nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) {
            return true;
        }
    }

    void loadApp() {
        // pakai cache (file versi ?v= & cek versi di aplikasi menjamin kode terbaru); tidak unduh ulang ±3 MB tiap buka
        web.getSettings().setCacheMode(online() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
        web.loadUrl(BASE + "?apk=1");
    }

    void js(String code) {
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }

    // ---------- file dari aplikasi lain & kembali dari login Google ----------
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (handleIntent(i) && web != null) js("window.__anzoIncoming&&__anzoIncoming()");
    }

    boolean handleIntent(Intent i) {
        if (i == null) return false;
        Uri d = i.getData();
        if (Intent.ACTION_VIEW.equals(i.getAction()) && d != null && "anzostudio".equals(d.getScheme())) {
            String q = d.getEncodedQuery();
            authPending = q == null ? "" : q;
            if (web != null) js("window.__gdAuth&&__gdAuth()");
            return false;
        }
        Uri u = null;
        if (Intent.ACTION_VIEW.equals(i.getAction())) u = d;
        else if (Intent.ACTION_SEND.equals(i.getAction())) u = i.getParcelableExtra(Intent.EXTRA_STREAM);
        if (u == null) return false;
        Target t = new Target();
        t.uri = u;
        t.name = displayName(u);
        incomingToken = register(t);
        return true;
    }

    String register(Target t) {
        String k = UUID.randomUUID().toString().replace("-", "");
        synchronized (targets) {
            targets.put(k, t);
        }
        return k;
    }

    Target get(String k) {
        synchronized (targets) {
            return k == null ? null : targets.get(k);
        }
    }

    String displayName(Uri u) {
        String n = null;
        try (Cursor c = getContentResolver().query(u, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (i >= 0) n = c.getString(i);
            }
        } catch (Exception ignored) {
        }
        if (n == null) n = u.getLastPathSegment();
        return n == null ? "file" : n;
    }

    String info(String k, Target t) {
        try {
            JSONObject o = new JSONObject();
            o.put("token", k);
            o.put("name", t.name == null ? "" : t.name);
            o.put("uri", t.uri == null ? "" : t.uri.toString());
            String mime = t.mime;
            if (mime == null && t.uri != null) {
                try { mime = getContentResolver().getType(t.uri); } catch (Exception ignored) { }
            }
            o.put("mime", mime == null ? "" : mime);
            return o.toString();
        } catch (Exception e) {
            return "";
        }
    }

    void takePerm(Uri u) {
        try {
            getContentResolver().takePersistableUriPermission(u,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (Exception e) {
            try {
                getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Exception ignored) {
            }
        }
    }

    // ---------- jembatan untuk halaman web ----------
    class Bridge {
        @JavascriptInterface
        public String version() {
            return versionName();
        }

        /** pilih file untuk dibuka; hasil ke window.__anzoPick(req, info) */
        @JavascriptInterface
        public void pickOpen(String req, String mime) {
            runOnUiThread(() -> {
                pickReq = req;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(mime == null || mime.isEmpty() ? "*/*" : mime);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                try {
                    startActivityForResult(i, RC_OPEN);
                } catch (Exception e) {
                    js("window.__anzoPick&&__anzoPick(" + JSONObject.quote(req) + ",null)");
                }
            });
        }

        /** dialog "simpan sebagai"; hasil ke window.__anzoPick(req, info) */
        @JavascriptInterface
        public void pickSave(String req, String name, String mime) {
            runOnUiThread(() -> {
                pickReq = req;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                i.putExtra(Intent.EXTRA_TITLE, name == null || name.isEmpty() ? "dokumen.pdf" : name);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                try {
                    startActivityForResult(i, RC_SAVE);
                } catch (Exception e) {
                    js("window.__anzoPick&&__anzoPick(" + JSONObject.quote(req) + ",null)");
                }
            });
        }

        /** token untuk menimpa file yang dulu dibuka (izin tulis tersimpan); "" kalau izinnya hilang */
        @JavascriptInterface
        public String tokenFor(String uri) {
            try {
                Uri u = Uri.parse(uri);
                for (UriPermission p : getContentResolver().getPersistedUriPermissions()) {
                    if (p.getUri().equals(u) && p.isWritePermission()) {
                        Target t = new Target();
                        t.uri = u;
                        t.name = displayName(u);
                        return register(t);
                    }
                }
            } catch (Exception ignored) {
            }
            return "";
        }

        @JavascriptInterface
        public String begin(String token) {
            Target t = get(token);
            if (t == null) return "File tidak dikenal";
            try {
                if (t.out != null) t.out.close();
                if (t.file != null) t.out = new FileOutputStream(t.file);
                else {
                    ContentResolver cr = getContentResolver();
                    OutputStream o;
                    try {
                        o = cr.openOutputStream(t.uri, "wt");
                    } catch (Exception e) {
                        o = cr.openOutputStream(t.uri, "w");
                    }
                    if (o == null) return "Tidak bisa menulis ke file ini";
                    t.out = o;
                }
                return "ok";
            } catch (Exception e) {
                return "Tidak bisa menulis: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public String chunk(String token, String b64) {
            Target t = get(token);
            if (t == null || t.out == null) return "File belum dibuka untuk ditulis";
            try {
                t.out.write(Base64.decode(b64, Base64.DEFAULT));
                return "ok";
            } catch (Exception e) {
                return "Gagal menulis: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public String end(String token) {
            Target t = get(token);
            if (t == null || t.out == null) return "ok";
            try {
                t.out.flush();
                t.out.close();
                t.out = null;
                return "ok";
            } catch (Exception e) {
                t.out = null;
                return "Gagal menutup file: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public String incoming() {
            String k = incomingToken;
            incomingToken = null;
            Target t = get(k);
            return t == null ? "" : info(k, t);
        }

        /** gambar di clipboard (mis. disalin dari ChatGPT) → info token, atau "" */
        @JavascriptInterface
        public String clipImage() {
            final String[] out = {""};
            final CountDownLatch done = new CountDownLatch(1);
            runOnUiThread(() -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    ClipData c = cm == null ? null : cm.getPrimaryClip();
                    if (c != null) {
                        for (int i = 0; i < c.getItemCount() && out[0].isEmpty(); i++) {
                            Uri u = c.getItemAt(i).getUri();
                            if (u == null) continue;
                            String mime = null;
                            try { mime = getContentResolver().getType(u); } catch (Exception ignored) { }
                            if (mime == null || mime.startsWith("image/")) {
                                // salin dulu ke cache: izin baca clipboard bisa hilang setelah ini
                                File d = new File(getCacheDir(), "clip");
                                d.mkdirs();
                                File f = new File(d, "clip-" + System.currentTimeMillis());
                                try (InputStream in = getContentResolver().openInputStream(u);
                                     OutputStream o = new FileOutputStream(f)) {
                                    byte[] buf = new byte[65536];
                                    int n;
                                    while (in != null && (n = in.read(buf)) > 0) o.write(buf, 0, n);
                                }
                                Target t = new Target();
                                t.file = f;
                                t.name = displayName(u);
                                t.mime = mime == null ? "image/png" : mime;
                                out[0] = info(register(t), t);
                            }
                        }
                    }
                } catch (Exception e) {
                    out[0] = "";
                }
                done.countDown();
            });
            try { done.await(5, TimeUnit.SECONDS); } catch (InterruptedException ignored) { }
            return out[0];
        }

        /** file sementara (untuk disalin/dibagikan) */
        @JavascriptInterface
        public String temp(String name) {
            File d = new File(getCacheDir(), "share");
            d.mkdirs();
            String safe = (name == null || name.isEmpty() ? "gambar.png" : name).replaceAll("[\\\\/:*?\"<>|]", "_");
            Target t = new Target();
            t.file = new File(d, safe);
            t.name = safe;
            return register(t);
        }

        /** salin gambar ke clipboard (bisa langsung di-paste di ChatGPT) */
        @JavascriptInterface
        public void copyImage(String token) {
            Target t = get(token);
            if (t == null || t.file == null) return;
            runOnUiThread(() -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    Uri u = ShareProvider.uriFor(t.file);
                    cm.setPrimaryClip(ClipData.newUri(getContentResolver(), "Gambar ANZO", u));
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void copyText(String text) {
            runOnUiThread(() -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    cm.setPrimaryClip(ClipData.newPlainText("Prompt", text));
                } catch (Exception ignored) {
                }
            });
        }

        /** bagikan gambar + teks (mis. ke aplikasi ChatGPT) */
        @JavascriptInterface
        public void share(String token, String mime, String text, String title) {
            Target t = get(token);
            if (t == null) return;
            runOnUiThread(() -> {
                Uri u = t.file != null ? ShareProvider.uriFor(t.file) : t.uri;
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType(mime == null || mime.isEmpty() ? "image/*" : mime);
                i.putExtra(Intent.EXTRA_STREAM, u);
                if (text != null && !text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
                i.setClipData(ClipData.newRawUri(t.name, u));
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(i, title == null || title.isEmpty() ? "Bagikan" : title));
            });
        }

        /* ---------- login Google Drive (lewat browser, kembali ke aplikasi) ---------- */
        @JavascriptInterface
        public String authResult() {
            String a = authPending;
            authPending = null;
            return a == null ? "" : a;
        }

        @JavascriptInterface
        public void openUrl(String url) {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(MainActivity.this::finish);
        }

        @JavascriptInterface
        public void reload() {
            runOnUiThread(MainActivity.this::loadApp);
        }
    }

    @Override
    protected void onActivityResult(int rc, int res, Intent data) {
        super.onActivityResult(rc, res, data);
        if (rc == RC_CHOOSER) {
            if (chooserCb == null) return;
            Uri[] r = null;
            if (res == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    ClipData cd = data.getClipData();
                    r = new Uri[cd.getItemCount()];
                    for (int i = 0; i < r.length; i++) r[i] = cd.getItemAt(i).getUri();
                } else if (data.getData() != null) r = new Uri[]{data.getData()};
            }
            chooserCb.onReceiveValue(r);
            chooserCb = null;
            return;
        }
        if (rc == RC_OPEN || rc == RC_SAVE) {
            String req = pickReq;
            pickReq = null;
            if (req == null) return;
            if (res != RESULT_OK || data == null || data.getData() == null) {
                js("window.__anzoPick&&__anzoPick(" + JSONObject.quote(req) + ",null)");
                return;
            }
            Uri u = data.getData();
            takePerm(u);
            Target t = new Target();
            t.uri = u;
            t.name = displayName(u);
            String inf = info(register(t), t);
            js("window.__anzoPick&&__anzoPick(" + JSONObject.quote(req) + "," + (inf.isEmpty() ? "null" : inf) + ")");
        }
    }

    // ---------- WebView ----------
    class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith("/web/anzo")) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, u));
            } catch (Exception ignored) {
            }
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            String p = u.getPath();
            if (HOST.equals(u.getHost()) && p != null && p.contains(FILE_PREFIX)) {
                Target t = get(p.substring(p.indexOf(FILE_PREFIX) + FILE_PREFIX.length()));
                Map<String, String> h = new HashMap<>();
                h.put("Cache-Control", "no-store");
                h.put("Access-Control-Allow-Origin", "*");
                try {
                    if (t == null) throw new Exception("not found");
                    InputStream in = t.file != null ? new FileInputStream(t.file) : getContentResolver().openInputStream(t.uri);
                    if (in == null) throw new Exception("not found");
                    String mime = t.mime;
                    if (mime == null && t.uri != null) {
                        try { mime = getContentResolver().getType(t.uri); } catch (Exception ignored) { }
                    }
                    return new WebResourceResponse(mime == null ? "application/octet-stream" : mime, null, 200, "OK", h, in);
                } catch (Exception e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
                }
            }
            return null;
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) {
                String html = "<html><head><meta name=viewport content='width=device-width,initial-scale=1'></head>"
                        + "<body style='background:#2b2d31;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:90vh;text-align:center;color:#eee'>"
                        + "<h3>Tidak ada koneksi internet</h3><p>Aplikasi perlu internet saat pertama dibuka.</p>"
                        + "<button onclick='AnzoApp.reload()' style='padding:12px 22px;border:0;border-radius:24px;background:#f39200;color:#111;font-size:16px'>Coba lagi</button>"
                        + "<p style='color:#999;font-size:12px'>APK " + versionName() + "</p></body></html>";
                v.loadDataWithBaseURL(BASE, html, "text/html", "utf-8", null);
            }
        }
    }

    class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (chooserCb != null) chooserCb.onReceiveValue(null);
            chooserCb = cb;
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            String[] acc = p.getAcceptTypes();
            String type = "*/*";
            if (acc != null && acc.length > 0 && acc[0] != null) {
                if (acc[0].startsWith("image")) type = "image/*";
                else if (acc[0].contains("pdf")) type = "application/pdf";
            }
            i.setType(type);
            if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(Intent.createChooser(i, "Pilih file"), RC_CHOOSER);
            } catch (Exception e) {
                chooserCb = null;
                return false;
            }
            return true;
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.__apkBack?__apkBack():'exit'", r -> {
            String v = r == null ? "" : r.replace("\"", "");
            if (!"handled".equals(v)) finish();
        });
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
