package com.fakecuan.divaskinsuit;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Unduh satu file dari Google Drive tanpa bergantung pada halaman web.
 * Koneksi putus: dilanjutkan dari byte terakhir yang sudah tersimpan (Range).
 */
final class DriveDownload {
    static final String API = "https://www.googleapis.com/drive/v3/files/";
    /** menyerah kalau selama ini tidak ada kemajuan sama sekali */
    static long GIVE_UP_MS = 10 * 60 * 1000;
    /** belum satu byte pun diterima: jangan membuat pengguna menunggu lama */
    static long NO_START_MS = 60 * 1000;
    static long STALL_MS = 45 * 1000;
    static long STEP_MS = 2000;

    private static class Retry extends IOException {
        Retry(String m) {
            super(m);
        }
    }

    final File file;
    final String url, token;
    final DriveUpload.Host host;
    /** -1 = belum diketahui */
    long total;
    String etag;
    volatile boolean cancelled;
    volatile long moved;
    volatile HttpURLConnection now;

    DriveDownload(File file, String id, String token, long size, DriveUpload.Host host) {
        this.file = file;
        this.url = API + id + "?alt=media&supportsAllDrives=true";
        this.token = token;
        this.total = size > 0 ? size : -1;
        this.host = host;
    }

    void cancel() {
        cancelled = true;
        HttpURLConnection c = now;
        if (c != null) c.disconnect();
    }

    void run() throws DriveUpload.Fail, InterruptedException {
        long best = 0, last = System.currentTimeMillis();
        int n = 0;
        for (; ; ) {
            String why;
            try {
                if (get(file.length())) return;
                why = "data belum lengkap";
            } catch (IOException e) {
                why = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            }
            if (cancelled) throw new DriveUpload.Fail(-1, "Dibatalkan");
            if (file.length() > best) {
                best = file.length();
                last = System.currentTimeMillis();
                n = 0;
            }
            if (System.currentTimeMillis() - last > (best > 0 ? GIVE_UP_MS : NO_START_MS))
                throw new DriveUpload.Fail(0, host.online() ? "Google Drive tidak merespons (" + why + ")" : "Tidak ada koneksi internet");
            host.waiting(true);
            pause(Math.min(30000, STEP_MS << Math.min(n++, 4)));
        }
    }

    private void pause(long ms) throws InterruptedException {
        boolean was = host.online();
        long end = System.currentTimeMillis() + ms;
        while (System.currentTimeMillis() < end && !cancelled) {
            Thread.sleep(Math.min(500, ms));
            if (!was && host.online()) return; // koneksi kembali: langsung lanjut
        }
    }

    /** @return true = file lengkap */
    private boolean get(long off) throws IOException, DriveUpload.Fail {
        final HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        final boolean[] on = {true};
        now = c;
        moved = System.currentTimeMillis();
        Thread dog = new Thread(() -> { // koneksi mati diam-diam: putuskan supaya bisa dilanjutkan
            try {
                while (on[0]) {
                    Thread.sleep(Math.min(2000, STALL_MS));
                    if (on[0] && System.currentTimeMillis() - moved > STALL_MS) {
                        c.disconnect();
                        return;
                    }
                }
            } catch (InterruptedException ignored) {
            }
        }, "unduh-pantau");
        dog.setDaemon(true);
        try {
            c.setConnectTimeout(20000);
            c.setReadTimeout((int) STALL_MS);
            c.setUseCaches(false);
            c.setRequestProperty("Authorization", "Bearer " + token);
            c.setRequestProperty("Accept-Encoding", "identity"); // ukuran & Range harus sesuai file asli
            if (off > 0) {
                c.setRequestProperty("Range", "bytes=" + off + "-");
                if (etag != null) c.setRequestProperty("If-Range", etag);
            }
            if (cancelled) return false;
            dog.start();
            int s = c.getResponseCode();
            if (s == 416 || (s == 206 && !fits(c, off))) { // file di Drive berubah: ulang dari awal
                wipe();
                throw new Retry("file di Drive berubah");
            }
            if (s != 200 && s != 206) throw bad(c, s);
            long at = s == 206 ? off : 0, len = c.getContentLengthLong();
            if (s == 200) {
                total = len >= 0 ? len : -1;
                String e = c.getHeaderField("ETag");
                etag = e == null || e.startsWith("W/") ? null : e;
            }
            if (total > 0 && file.getParentFile().getUsableSpace() < total - at + (8 << 20))
                throw new DriveUpload.Fail(0, "Memori HP tidak cukup untuk file ini");
            host.waiting(false);
            host.sent(at, total);
            try (InputStream in = c.getInputStream(); RandomAccessFile out = new RandomAccessFile(file, "rw")) {
                out.setLength(at);
                out.seek(at);
                byte[] b = new byte[64 * 1024];
                int k;
                while ((k = in.read(b)) > 0) {
                    try {
                        out.write(b, 0, k);
                    } catch (IOException e) {
                        throw new DriveUpload.Fail(0, "File tidak bisa ditulis ke memori HP. Kosongkan memori, lalu coba lagi");
                    }
                    at += k;
                    moved = System.currentTimeMillis();
                    host.sent(at, total);
                    if (cancelled) return false;
                }
            }
            if (total < 0) total = at;
            if (at > total) {
                wipe();
                throw new Retry("ukuran file tidak cocok");
            }
            return at == total;
        } finally {
            on[0] = false;
            dog.interrupt();
            now = null;
            c.disconnect();
        }
    }

    private void wipe() throws IOException {
        try (RandomAccessFile f = new RandomAccessFile(file, "rw")) {
            f.setLength(0);
        }
        etag = null;
        total = -1;
    }

    /** Content-Range: bytes 100-999/1000 harus melanjutkan file yang sama */
    private boolean fits(HttpURLConnection c, long off) {
        String r = c.getHeaderField("Content-Range");
        try {
            String v = r.substring(r.indexOf(' ') + 1);
            String all = v.substring(v.indexOf('/') + 1).trim();
            return Long.parseLong(v.substring(0, v.indexOf('-')).trim()) == off
                    && ("*".equals(all) || total < 0 || Long.parseLong(all) == total);
        } catch (Exception e) {
            return false;
        }
    }

    /** galat sementara = Retry (dicoba lagi), selain itu Fail */
    private static IOException bad(HttpURLConnection c, int s) throws DriveUpload.Fail {
        String msg = "", reason = "";
        try (InputStream in = c.getErrorStream()) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            JSONObject e = new JSONObject(new String(o.toByteArray(), StandardCharsets.UTF_8)).getJSONObject("error");
            msg = e.optString("message");
            reason = String.valueOf(e.optJSONArray("errors"));
        } catch (Exception ignored) {
        }
        if (s >= 500 || s == 429 || s == 408 || (s == 403 && reason.contains("ateLimitExceeded"))) return new Retry("Drive " + s);
        if (s == 401) throw new DriveUpload.Fail(401, "Login Google Drive sudah habis masa berlakunya");
        if (s == 404) throw new DriveUpload.Fail(404, "File tidak ditemukan di Google Drive");
        throw new DriveUpload.Fail(s, "Drive " + s + (msg.isEmpty() ? "" : ": " + msg));
    }
}
