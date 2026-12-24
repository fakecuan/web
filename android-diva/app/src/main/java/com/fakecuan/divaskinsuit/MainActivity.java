package com.fakecuan.divaskinsuit;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Bundle;
import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.regex.Pattern;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/**
 * Pembungkus Android untuk https://fakecuan.github.io/web/sseditor/
 * Halaman web memakai jembatan "DivaNative" untuk buka/simpan file langsung
 * (simpan menimpa file yang sama) dan berbagi video.
 */
public class MainActivity extends Activity {
    static final String HOST = "fakecuan.github.io";
    static final String BASE = "https://fakecuan.github.io/web/sseditor/";
    static final String FILE_PREFIX = "/__diva/f/";
    static final int RC_CHOOSER = 11;
    static final int RC_PICK = 12;
    static final int RC_TREE = 13;
    String authPending;
    /** dipakai UpdateActivity untuk mencadangkan tab sebelum memasang */
    static MainActivity self;
    Consumer<Boolean> flushCb;

    WebView web;
    ValueCallback<Uri[]> chooserCb;
    String pickReq;
    boolean pickSave;

    /** token -> target file (Uri dari Android atau file sementara) */
    static class Target {
        Uri uri;
        File file;
        String name;
        String mime;
        OutputStream out;
    }

    final Map<String, Target> targets = new HashMap<>();
    String incomingToken;
    volatile boolean resumed;
    /** jendela pilih lokasi yang diminta saat aplikasi di latar; dibuka saat aplikasi kembali tampil */
    Runnable pendingPick;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        self = this;
        UpdateCheck.run(this);
        SaveService.leftovers(getApplicationContext());
        createWeb();
        handleIntent(getIntent());
        loadApp();
    }

    void createWeb() {
        web = new WebView(this);
        setContentView(web);
        WebView.setWebContentsDebuggingEnabled(true);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setUserAgentString(s.getUserAgentString() + " DivaSkinsuitApp/" + versionName());

        web.addJavascriptInterface(new Bridge(), "DivaNative");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, ua, cd, mime, len) ->
                web.evaluateJavascript("window.toast&&toast('Gunakan tombol Simpan / Unduh di aplikasi')", null));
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
        // Online: selalu ambil versi terbaru. Offline: pakai salinan terakhir.
        web.getSettings().setCacheMode(online() ? WebSettings.LOAD_NO_CACHE : WebSettings.LOAD_CACHE_ELSE_NETWORK);
        web.loadUrl(BASE + "?apk=1");
    }

    // ---------- file yang dibuka dari aplikasi lain ("Buka dengan") ----------
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (handleIntent(i) && web != null) {
            web.evaluateJavascript("window.__divaIncoming&&__divaIncoming()", null);
        }
    }

    boolean handleIntent(Intent i) {
        if (i == null) return false;
        Uri u = null;
        if (Intent.ACTION_VIEW.equals(i.getAction()) && i.getData() != null && "divaskinsuit".equals(i.getData().getScheme())) {
            String q = i.getData().getEncodedQuery();
            authPending = q == null ? "" : q;
            if (web != null) js("window.__gdAuth&&__gdAuth()");
            return false;
        }
        if (Intent.ACTION_VIEW.equals(i.getAction())) u = i.getData();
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
            return targets.get(k);
        }
    }

    Target take(String k) {
        synchronized (targets) {
            return targets.remove(k);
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

    long size(Uri u) {
        try (Cursor c = getContentResolver().query(u, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int i = c.getColumnIndex(OpenableColumns.SIZE);
                if (i >= 0 && !c.isNull(i)) return c.getLong(i);
            }
        } catch (Exception ignored) {
        }
        return -1;
    }

    String info(String token, Target t) {
        try {
            JSONObject o = new JSONObject();
            o.put("token", token);
            o.put("name", t.name);
            o.put("size", t.uri != null ? size(t.uri) : (t.file != null ? t.file.length() : -1));
            return o.toString();
        } catch (Exception e) {
            return "null";
        }
    }

    void js(String code) {
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }

    /** cadangkan semua tab; hasil lewat Bridge.updFlushed. Halaman yang belum termuat tidak punya perubahan baru */
    void flushTabs(Consumer<Boolean> cb) {
        runOnUiThread(() -> {
            flushCb = cb;
            web.evaluateJavascript("(function(){if(!window.__divaFlush)return 'none';__divaFlush().then(function(o){DivaNative.updFlushed(!!o)},"
                    + "function(){DivaNative.updFlushed(false)});return 'wait'})()", r -> {
                if (r == null || !r.contains("wait")) flushed(true);
            });
        });
    }

    void flushed(boolean ok) {
        Consumer<Boolean> cb = flushCb;
        flushCb = null;
        if (cb != null) cb.accept(ok);
    }

    // ---------- jembatan untuk halaman web ----------
    class Bridge {
        @JavascriptInterface
        public String version() {
            return versionName();
        }

        /** APK ini mengunduh dan memasang versi baru sendiri: halaman tidak perlu menampilkan bilah Unduh */
        @JavascriptInterface
        public boolean updNative() {
            return true;
        }

        @JavascriptInterface
        public void updFlushed(boolean ok) {
            runOnUiThread(() -> flushed(ok));
        }

        /** mode "open" = pilih file untuk dibuka (tetap bisa ditimpa), "save" = buat file baru */
        @JavascriptInterface
        public void pick(String req, String mode, String name, String mime) {
            runOnUiThread(() -> {
                pickReq = req;
                pickSave = "save".equals(mode);
                Intent i;
                if (pickSave) {
                    i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                    i.putExtra(Intent.EXTRA_TITLE, name == null ? "file" : name);
                } else {
                    i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                }
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                Runnable open = () -> {
                    pickReq = req;
                    try {
                        startActivityForResult(i, RC_PICK);
                    } catch (Exception e) {
                        js("window.__divaPick&&__divaPick(" + JSONObject.quote(req) + ",null)");
                    }
                };
                if (resumed) open.run();
                else { // Android tidak mengizinkan membuka jendela dari latar belakang
                    pendingPick = open;
                    if (pickSave) SaveService.askPlace(MainActivity.this, name);
                }
            });
        }

        /* ---------- simpan di latar belakang (layanan SaveService) ---------- */

        /** halaman mulai menyiapkan file: jaga aplikasi tetap hidup dan tampilkan notifikasi */
        @JavascriptInterface
        public String bgHold(String name) {
            return SaveService.hold(getApplicationContext(), name);
        }

        /** kabar dari halaman; false = penahan sudah tidak berlaku */
        @JavascriptInterface
        public boolean bgText(String id, String name, String text, int pct) {
            return SaveService.holdText(id, name, text, pct);
        }

        /** selesai menyiapkan. msg diisi = gagal, tampil di notifikasi */
        @JavascriptInterface
        public void bgEnd(String id, String msg) {
            SaveService.release(getApplicationContext(), id, msg);
        }

        /** file butuh pilihan lokasi, sedangkan aplikasi sedang di latar */
        @JavascriptInterface
        public void bgAsk(String name) {
            runOnUiThread(() -> {
                if (!resumed) SaveService.askPlace(MainActivity.this, name);
            });
        }

        /** file sementara milik aplikasi; diisi lewat begin/chunk/end, lalu saveDrive / saveDevice */
        @JavascriptInterface
        public String spoolNew(String name) {
            Target t = new Target();
            t.file = new File(SaveService.spoolDir(MainActivity.this), UUID.randomUUID().toString());
            t.name = name;
            return register(t);
        }

        @JavascriptInterface
        public void spoolDrop(String token) {
            Target t = take(token);
            if (t != null && t.file != null) t.file.delete();
        }

        @JavascriptInterface
        public String saveDevice(String spool, String token, String name) {
            Target d = get(token);
            Target f = d == null ? null : take(spool);
            if (f == null) return "";
            return SaveService.device(getApplicationContext(), f.file, name, d.uri, d.file).id;
        }

        /** json: url, method, token, meta, mime, name */
        @JavascriptInterface
        public String saveDrive(String spool, String json) {
            try {
                JSONObject o = new JSONObject(json);
                String url = o.getString("url"), method = o.getString("method");
                if (!(url.startsWith(DriveUpload.API + "?") || url.startsWith(DriveUpload.API + "/"))) return "";
                if (!("POST".equals(method) || "PATCH".equals(method))) return "";
                Target f = take(spool);
                if (f == null) return "";
                return SaveService.drive(getApplicationContext(), f.file, o.getString("name"), url, method,
                        o.getString("token"), o.optString("meta"), o.optString("mime")).id;
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public String saveStatus(String id) {
            return SaveService.status(id);
        }

        /* ---------- unduh dari Google Drive di latar belakang ---------- */

        /** json: id, name, token, size, again (data untuk membuka lagi kalau halaman hilang; boleh kosong) */
        @JavascriptInterface
        public String loadDrive(String json) {
            try {
                JSONObject o = new JSONObject(json);
                String id = o.getString("id");
                if (!id.matches("[A-Za-z0-9_-]+")) return "";
                return SaveService.load(getApplicationContext(), id, o.getString("name"), o.getString("token"),
                        o.optLong("size", -1), o.optString("again")).id;
            } catch (Exception e) {
                return "";
            }
        }

        /** token untuk membaca file yang sudah selesai diunduh */
        @JavascriptInterface
        public String loadFile(String id) {
            SaveService.Job j = SaveService.job(id);
            if (j == null || !j.load || !"ok".equals(j.state)) return "";
            Target t = new Target();
            t.file = j.file;
            t.name = j.name;
            return register(t);
        }

        /** halaman sudah memegang isi file: salinan di memori aplikasi dihapus */
        @JavascriptInterface
        public void loadTaken(String id, String token) {
            take(token);
            SaveService.loadTaken(getApplicationContext(), id);
        }

        /** file sudah terbuka (atau gagal dibuka) di halaman */
        @JavascriptInterface
        public void loadEnd(String id) {
            SaveService.release(getApplicationContext(), id, "");
        }

        @JavascriptInterface
        public void loadLater(String id) {
            SaveService.loadLater(id);
        }

        @JavascriptInterface
        public void loadCancel(String id) {
            SaveService.loadCancel(getApplicationContext(), id);
        }

        @JavascriptInterface
        public boolean notifOk() {
            return SaveService.manager(MainActivity.this).areNotificationsEnabled();
        }

        /** isi papan klip: gambar (token file) atau teks */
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
                            ClipData.Item it = c.getItemAt(i);
                            Uri u = it.getUri();
                            if (u != null) {
                                String mime = null;
                                try { mime = getContentResolver().getType(u); } catch (Exception ignored) { }
                                if (mime == null || mime.startsWith("image/")) {
                                    Target t = new Target();
                                    t.uri = u;
                                    t.name = displayName(u);
                                    String k = register(t);
                                    JSONObject o = new JSONObject(info(k, t));
                                    o.put("mime", mime == null ? "" : mime);
                                    out[0] = o.toString();
                                }
                            }
                        }
                        if (out[0].isEmpty() && c.getItemCount() > 0) {
                            CharSequence tx = c.getItemAt(0).coerceToText(MainActivity.this);
                            if (tx != null && tx.length() > 0) {
                                JSONObject o = new JSONObject();
                                o.put("text", tx.toString());
                                out[0] = o.toString();
                            }
                        }
                    }
                } catch (Exception e) {
                    out[0] = "";
                }
                done.countDown();
            });
            try { done.await(3, TimeUnit.SECONDS); } catch (InterruptedException ignored) { }
            return out[0];
        }

        @JavascriptInterface
        public String incoming() {
            String k = incomingToken;
            incomingToken = null;
            if (k == null) { // unduhan yang selesai setelah halamannya hilang
                JSONObject o = SaveService.nextLoad(getApplicationContext());
                if (o == null) return "";
                Target d = new Target();
                d.file = new File(SaveService.loadDir(MainActivity.this), o.optString("load") + ".bin");
                d.name = o.optString("name");
                try {
                    o.put("token", register(d));
                } catch (Exception e) {
                    return "";
                }
                return o.toString();
            }
            Target t = get(k);
            return t == null ? "" : info(k, t);
        }

        /** file sementara (untuk dibagikan) */
        @JavascriptInterface
        public String temp(String name) {
            File d = new File(getCacheDir(), "share");
            d.mkdirs();
            String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
            Target t = new Target();
            t.file = new File(d, safe);
            t.name = safe;
            return register(t);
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

        /** Salin file gambar sementara ke papan klip (bisa ditempel di aplikasi lain). */
        @JavascriptInterface
        public String copyImage(String token, String label) {
            Target t = get(token);
            if (t == null) return "File tidak dikenal";
            final String[] out = {"ok"};
            final CountDownLatch done = new CountDownLatch(1);
            runOnUiThread(() -> {
                try {
                    Uri u = t.file != null ? ShareProvider.uriFor(t.file) : t.uri;
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm == null) out[0] = "Papan klip tidak tersedia";
                    else cm.setPrimaryClip(ClipData.newUri(getContentResolver(), label == null || label.isEmpty() ? "gambar" : label, u));
                } catch (Exception e) {
                    out[0] = "Gagal menyalin: " + e.getMessage();
                } finally {
                    done.countDown();
                }
            });
            try { done.await(); } catch (InterruptedException ignored) { }
            return out[0];
        }

        @JavascriptInterface
        public void share(String token, String mime, String title) {
            Target t = get(token);
            if (t == null) return;
            runOnUiThread(() -> {
                Uri u = t.file != null ? ShareProvider.uriFor(t.file) : t.uri;
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                i.putExtra(Intent.EXTRA_STREAM, u);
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

        /* ---------- folder di HP (izin folder sekali, lalu bisa dijelajah) ---------- */
        @JavascriptInterface
        public void treeAdd(String req) {
            runOnUiThread(() -> {
                pickReq = req;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                try {
                    startActivityForResult(i, RC_TREE);
                } catch (Exception e) {
                    js("window.__divaTree&&__divaTree(" + JSONObject.quote(req) + ",null)");
                }
            });
        }

        @JavascriptInterface
        public String treeList(String tree, String docId) {
            try {
                Uri t = Uri.parse(tree);
                String id = docId == null || docId.isEmpty() ? DocumentsContract.getTreeDocumentId(t) : docId;
                Uri ch = DocumentsContract.buildChildDocumentsUriUsingTree(t, id);
                String[] cols = {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE,
                        DocumentsContract.Document.COLUMN_LAST_MODIFIED};
                JSONArray a = new JSONArray();
                try (Cursor c = getContentResolver().query(ch, cols, null, null, null)) {
                    while (c != null && c.moveToNext()) {
                        JSONObject o = new JSONObject();
                        String mime = c.getString(2);
                        o.put("id", c.getString(0));
                        o.put("name", c.getString(1));
                        o.put("dir", DocumentsContract.Document.MIME_TYPE_DIR.equals(mime));
                        o.put("mime", mime == null ? "" : mime);
                        o.put("size", c.isNull(3) ? -1 : c.getLong(3));
                        o.put("mod", c.isNull(4) ? 0 : c.getLong(4));
                        a.put(o);
                    }
                }
                return a.toString();
            } catch (Exception e) {
                return "{\"error\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}";
            }
        }

        @JavascriptInterface
        public String treeOpen(String tree, String docId, String name) {
            try {
                Target t = new Target();
                t.uri = DocumentsContract.buildDocumentUriUsingTree(Uri.parse(tree), docId);
                t.name = name == null || name.isEmpty() ? displayName(t.uri) : name;
                return info(register(t), t);
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public String treeCreate(String tree, String parentDocId, String name, String mime) {
            try {
                Uri t = Uri.parse(tree);
                String pid = parentDocId == null || parentDocId.isEmpty() ? DocumentsContract.getTreeDocumentId(t) : parentDocId;
                Uri p = DocumentsContract.buildDocumentUriUsingTree(t, pid);
                Uri n = DocumentsContract.createDocument(getContentResolver(), p,
                        mime == null || mime.isEmpty() ? "application/octet-stream" : mime, name);
                if (n == null) return "";
                Target tg = new Target();
                tg.uri = n;
                tg.name = displayName(n);
                JSONObject o = new JSONObject(info(register(tg), tg));
                o.put("id", DocumentsContract.getDocumentId(n));
                return o.toString();
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void treeDrop(String tree) {
            try {
                getContentResolver().releasePersistableUriPermission(Uri.parse(tree),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (Exception ignored) {
            }
        }

        /* ---------- akses semua file di HP (seperti file manager) ---------- */
        @JavascriptInterface
        public boolean fsAllowed() {
            if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
            return checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public void fsRequest() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= 30) {
                        Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getPackageName()));
                        try {
                            startActivity(i);
                        } catch (Exception e) {
                            startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
                        }
                    } else {
                        requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE}, 21);
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public String fsRoot() {
            return Environment.getExternalStorageDirectory().getAbsolutePath();
        }

        JSONObject fo(File f) throws Exception {
            JSONObject o = new JSONObject();
            o.put("id", f.getAbsolutePath());
            o.put("name", f.getName());
            o.put("dir", f.isDirectory());
            o.put("size", f.isDirectory() ? -1 : f.length());
            o.put("mod", f.lastModified());
            o.put("parent", f.getParent());
            return o;
        }

        @JavascriptInterface
        public String fsList(String path) {
            try {
                File d = new File(path);
                File[] l = d.listFiles();
                if (l == null) return "{\"error\":\"Folder tidak bisa dibaca\"}";
                JSONArray a = new JSONArray();
                for (File f : l) if (!f.getName().startsWith(".")) a.put(fo(f));
                return a.toString();
            } catch (Exception e) {
                return "{\"error\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}";
            }
        }

        /** cari file desain terbaru (berjalan di latar, hasil lewat __divaRecent) */
        @JavascriptInterface
        public void fsRecent(String req, String exts, int max) {
            new Thread(() -> {
                String out = "[]";
                try {
                    Pattern pt = Pattern.compile("\\.(" + exts + ")$", Pattern.CASE_INSENSITIVE);
                    List<File> found = new ArrayList<>();
                    int[] seen = {0};
                    walk(Environment.getExternalStorageDirectory(), 0, pt, found, seen);
                    found.sort((x, y) -> Long.compare(y.lastModified(), x.lastModified()));
                    JSONArray a = new JSONArray();
                    for (int i = 0; i < found.size() && i < max; i++) a.put(fo(found.get(i)));
                    out = a.toString();
                } catch (Exception ignored) {
                }
                js("window.__divaRecent&&__divaRecent(" + JSONObject.quote(req) + "," + out + ")");
            }).start();
        }

        void walk(File d, int depth, Pattern pt, List<File> found, int[] seen) {
            if (depth > 6 || seen[0] > 40000) return;
            File[] l = d.listFiles();
            if (l == null) return;
            for (File f : l) {
                seen[0]++;
                String n = f.getName();
                if (n.startsWith(".")) continue;
                if (f.isDirectory()) {
                    if (depth == 0 && n.equals("Android")) continue;
                    walk(f, depth + 1, pt, found, seen);
                } else if (pt.matcher(n).find()) found.add(f);
            }
        }

        @JavascriptInterface
        public String fsOpen(String path) {
            try {
                Target t = new Target();
                t.file = new File(path);
                t.name = t.file.getName();
                return info(register(t), t);
            } catch (Exception e) {
                return "";
            }
        }

        /** file baru (atau menimpa) di folder; ditulis lewat begin/chunk/end */
        @JavascriptInterface
        public String fsCreate(String dir, String name) {
            try {
                String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                Target t = new Target();
                t.file = new File(dir, safe);
                t.name = safe;
                JSONObject o = new JSONObject(info(register(t), t));
                o.put("id", t.file.getAbsolutePath());
                return o.toString();
            } catch (Exception e) {
                return "";
            }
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
    protected void onPause() {
        resumed = false;
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        SaveService.askDone(this);
        SaveService.seen(this);
        Runnable p = pendingPick;
        pendingPick = null;
        if (p != null) p.run();
        if (web != null) web.evaluateJavascript("window.__divaResume&&__divaResume()", null);
    }

    @Override
    public void onRequestPermissionsResult(int rc, String[] p, int[] r) {
        super.onRequestPermissionsResult(rc, p, r);
        if (web != null) web.evaluateJavascript("window.__divaResume&&__divaResume()", null);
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
        if (rc == RC_TREE) {
            String req = pickReq;
            pickReq = null;
            if (res != RESULT_OK || data == null || data.getData() == null) {
                js("window.__divaTree&&__divaTree(" + JSONObject.quote(req) + ",null)");
                return;
            }
            Uri u = data.getData();
            try {
                getContentResolver().takePersistableUriPermission(u,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (Exception ignored) {
            }
            String id = DocumentsContract.getTreeDocumentId(u);
            String name = displayName(DocumentsContract.buildDocumentUriUsingTree(u, id));
            try {
                JSONObject o = new JSONObject();
                o.put("uri", u.toString());
                o.put("id", id);
                o.put("name", name);
                js("window.__divaTree&&__divaTree(" + JSONObject.quote(req) + "," + o + ")");
            } catch (Exception e) {
                js("window.__divaTree&&__divaTree(" + JSONObject.quote(req) + ",null)");
            }
            return;
        }
        if (rc == RC_PICK) {
            String req = pickReq;
            pickReq = null;
            if (res != RESULT_OK || data == null || data.getData() == null) {
                js("window.__divaPick&&__divaPick(" + JSONObject.quote(req) + ",null)");
                return;
            }
            Uri u = data.getData();
            try {
                getContentResolver().takePersistableUriPermission(u,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (Exception e) {
                try {
                    getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception ignored) {
                }
            }
            Target t = new Target();
            t.uri = u;
            t.name = displayName(u);
            String k = register(t);
            js("window.__divaPick&&__divaPick(" + JSONObject.quote(req) + "," + info(k, t) + ")");
        }
    }

    // ---------- WebView ----------
    class Client extends WebViewClient {
        @Override
        public void onPageStarted(WebView v, String url, Bitmap icon) {
            SaveService.releaseAll(getApplicationContext(), "Halaman dimuat ulang sebelum file selesai disiapkan.");
        }

        /** Android menghentikan mesin halaman (memori penuh): unggahan yang sudah berjalan tetap lanjut, halaman dimuat ulang */
        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            SaveService.releaseAll(getApplicationContext(), "Memori HP penuh sebelum file selesai disiapkan.");
            if (v == web) {
                pendingPick = null;
                createWeb();
                v.destroy();
                loadApp();
            }
            return true;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (HOST.equals(u.getHost())) return false;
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
                String k = p.substring(p.indexOf(FILE_PREFIX) + FILE_PREFIX.length());
                Target t = get(k);
                Map<String, String> h = new HashMap<>();
                h.put("Cache-Control", "no-store");
                h.put("Access-Control-Allow-Origin", "*");
                try {
                    InputStream in = t == null ? null
                            : (t.file != null ? new java.io.FileInputStream(t.file) : getContentResolver().openInputStream(t.uri));
                    if (in == null) throw new Exception("not found");
                    return new WebResourceResponse("application/octet-stream", null, 200, "OK", h, in);
                } catch (Exception e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h,
                            new java.io.ByteArrayInputStream(new byte[0]));
                }
            }
            return null;
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) {
                String html = "<html><head><meta name=viewport content='width=device-width,initial-scale=1'></head>"
                        + "<body style='font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:90vh;text-align:center;color:#333'>"
                        + "<h3>Tidak ada koneksi internet</h3><p>Aplikasi perlu internet saat pertama dibuka.</p>"
                        + "<button onclick='DivaNative.reload()' style='padding:12px 22px;border:0;border-radius:24px;background:#e8661c;color:#fff;font-size:16px'>Coba lagi</button></body></html>";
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
            if (acc != null && acc.length > 0 && acc[0] != null && acc[0].startsWith("image")) type = "image/*";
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

    // tombol kembali: tutup jendela di aplikasi dulu, baru keluar
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.__divaBack?__divaBack():'exit'", r -> {
            String v = r == null ? "" : r.replace("\"", "");
            if ("handled".equals(v)) return;
            if ("dirty".equals(v)) {
                new AlertDialog.Builder(this)
                        .setMessage("Ada perubahan yang belum disimpan. Keluar dari aplikasi?")
                        .setPositiveButton("Keluar", (d, w) -> finish())
                        .setNegativeButton("Batal", null)
                        .show();
                return;
            }
            finish();
        });
    }

    @Override
    protected void onDestroy() {
        SaveService.releaseAll(getApplicationContext(), "Aplikasi ditutup sebelum file selesai disiapkan.");
        if (self == this) self = null;
        flushed(true);
        if (web != null) web.destroy();
        super.onDestroy();
    }

    @SuppressWarnings("unused")
    void hideSystemUi() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
}
