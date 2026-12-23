package com.fakecuan.divaskinsuit;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.ProtocolException;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Unggah satu file ke Google Drive (resumable upload) tanpa bergantung pada halaman web.
 * Koneksi putus: tanya Drive sudah sampai byte berapa, lalu lanjut dari situ.
 * File lama di Drive baru diganti setelah unggahan lengkap.
 */
final class DriveUpload {
    static final String API = "https://www.googleapis.com/upload/drive/v3/files";
    /** menyerah kalau selama ini tidak ada kemajuan sama sekali */
    static long GIVE_UP_MS = 10 * 60 * 1000;
    static long STALL_MS = 60 * 1000;
    static long STEP_MS = 2000;

    interface Host {
        void sent(long n, long total);

        void waiting(boolean w);

        boolean online();
    }

    static class Fail extends Exception {
        final int code;

        Fail(int code, String msg) {
            super(msg);
            this.code = code;
        }
    }

    private static class Retry extends IOException {
        Retry(String m) {
            super(m);
        }
    }

    final File file;
    final String url, method, token, meta, mime;
    final Host host;
    final long total;
    String loc;
    volatile long moved;

    DriveUpload(File file, String url, String method, String token, String meta, String mime, Host host) {
        this.file = file;
        this.url = url;
        this.method = method;
        this.token = token;
        this.meta = meta == null || meta.isEmpty() ? "{}" : meta;
        this.mime = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
        this.host = host;
        this.total = file.length();
    }

    /** @return jawaban JSON dari Drive (id, name, parents) */
    String run() throws Fail, InterruptedException {
        if (total <= 0) throw new Fail(0, "File kosong, tidak diunggah");
        long best = -1, last = System.currentTimeMillis();
        int n = 0;
        for (; ; ) {
            String why;
            try {
                long off = 0;
                if (loc == null) open();
                else {
                    Object q = query();
                    if (q instanceof String) return (String) q;
                    off = (Long) q;
                }
                if (off > best) {
                    if (best >= 0 || off > 0) n = 0;
                    best = off;
                    last = System.currentTimeMillis();
                }
                host.waiting(false);
                String done = put(off);
                if (done != null) return done;
                why = "Drive belum menerima semua data";
            } catch (IOException e) {
                why = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            }
            if (System.currentTimeMillis() - last > GIVE_UP_MS)
                throw new Fail(0, host.online() ? "Drive tidak merespons (" + why + ")" : "Tidak ada koneksi internet");
            host.waiting(true);
            pause(Math.min(30000, STEP_MS << Math.min(n++, 4)));
        }
    }

    private void pause(long ms) throws InterruptedException {
        boolean was = host.online();
        long end = System.currentTimeMillis() + ms;
        while (System.currentTimeMillis() < end) {
            Thread.sleep(Math.min(500, ms));
            if (!was && host.online()) return; // koneksi kembali: langsung lanjut
        }
    }

    private HttpURLConnection conn(String u, String m) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(120000);
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        try {
            c.setRequestMethod(m);
        } catch (ProtocolException e) {
            c.setRequestMethod("POST");
            c.setRequestProperty("X-HTTP-Method-Override", m);
        }
        return c;
    }

    private void open() throws IOException, Fail {
        HttpURLConnection c = conn(url, method);
        try {
            byte[] b = meta.getBytes(StandardCharsets.UTF_8);
            c.setRequestProperty("Authorization", "Bearer " + token);
            c.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            c.setRequestProperty("X-Upload-Content-Type", mime);
            c.setRequestProperty("X-Upload-Content-Length", String.valueOf(total));
            c.setDoOutput(true);
            c.setFixedLengthStreamingMode(b.length);
            try (OutputStream o = c.getOutputStream()) {
                o.write(b);
            }
            int s = c.getResponseCode();
            if (s != 200 && s != 201) throw bad(c, s);
            String l = c.getHeaderField("Location");
            if (l == null || l.isEmpty()) throw new Fail(s, "Drive tidak memberi alamat unggah");
            loc = l;
        } finally {
            c.disconnect();
        }
    }

    /** @return String = sudah selesai, Long = jumlah byte yang sudah diterima */
    private Object query() throws IOException, Fail {
        HttpURLConnection c = conn(loc, "PUT");
        try {
            c.setRequestProperty("Content-Range", "bytes */" + total);
            c.setDoOutput(true);
            c.setFixedLengthStreamingMode(0);
            c.getOutputStream().close();
            int s = c.getResponseCode();
            if (s == 200 || s == 201) return body(c.getInputStream());
            if (s == 308) return received(c);
            if (s == 404 || s == 410) {
                loc = null;
                throw new Retry("sesi unggah habis");
            }
            throw bad(c, s);
        } finally {
            c.disconnect();
        }
    }

    private static long received(HttpURLConnection c) {
        String r = c.getHeaderField("Range"); // bytes=0-12345
        if (r == null) return 0L;
        try {
            return Long.parseLong(r.substring(r.lastIndexOf('-') + 1).trim()) + 1;
        } catch (Exception e) {
            return 0L;
        }
    }

    private String put(long off) throws IOException, Fail {
        final HttpURLConnection c = conn(loc, "PUT");
        final boolean[] writing = {true};
        moved = System.currentTimeMillis();
        Thread dog = new Thread(() -> { // koneksi mati diam-diam: putuskan supaya bisa dilanjutkan
            try {
                while (writing[0]) {
                    Thread.sleep(Math.min(2000, STALL_MS));
                    if (writing[0] && System.currentTimeMillis() - moved > STALL_MS) {
                        c.disconnect();
                        return;
                    }
                }
            } catch (InterruptedException ignored) {
            }
        }, "unggah-pantau");
        dog.setDaemon(true);
        try (RandomAccessFile in = new RandomAccessFile(file, "r")) {
            c.setRequestProperty("Content-Type", mime);
            if (off > 0) c.setRequestProperty("Content-Range", "bytes " + off + "-" + (total - 1) + "/" + total);
            c.setDoOutput(true);
            c.setFixedLengthStreamingMode(total - off);
            dog.start();
            in.seek(off);
            byte[] buf = new byte[64 * 1024];
            long at = off;
            host.sent(at, total);
            OutputStream o = c.getOutputStream();
            int k;
            while (at < total && (k = in.read(buf, 0, (int) Math.min(buf.length, total - at))) > 0) {
                o.write(buf, 0, k);
                at += k;
                moved = System.currentTimeMillis();
                host.sent(at, total);
            }
            o.flush();
            o.close();
            writing[0] = false;
            int s = c.getResponseCode();
            if (s == 200 || s == 201) return body(c.getInputStream());
            if (s == 308) return null;
            if (s == 404 || s == 410) {
                loc = null;
                return null;
            }
            throw bad(c, s);
        } finally {
            writing[0] = false;
            dog.interrupt();
            c.disconnect();
        }
    }

    /** galat sementara = Retry (dicoba lagi), selain itu Fail */
    private static IOException bad(HttpURLConnection c, int s) throws Fail {
        String msg = "", reason = "";
        try {
            JSONObject e = new JSONObject(body(c.getErrorStream())).getJSONObject("error");
            msg = e.optString("message");
            reason = String.valueOf(e.optJSONArray("errors"));
        } catch (Exception ignored) {
        }
        if (s >= 500 || s == 429 || s == 408 || (s == 403 && reason.contains("ateLimitExceeded"))) return new Retry("Drive " + s);
        if (s == 401) throw new Fail(401, "Login Google Drive sudah habis masa berlakunya");
        if (reason.contains("storageQuotaExceeded")) throw new Fail(s, "Penyimpanan Google Drive penuh");
        throw new Fail(s, "Drive " + s + (msg.isEmpty() ? "" : ": " + msg));
    }

    private static String body(InputStream in) throws IOException {
        if (in == null) return "";
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[8192];
        int n;
        while ((n = in.read(b)) > 0) o.write(b, 0, n);
        in.close();
        return new String(o.toByteArray(), StandardCharsets.UTF_8);
    }
}
