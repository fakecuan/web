package com.fakecuan.makerworld;

import android.app.Activity;
import android.content.Intent;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.RandomAccessFile;

/**
 * Jendela MakerWorld di dalam APK admin. Unduhan 3MF ditangkap ke folder cache aplikasi
 * (bukan ke penyimpanan HP), lalu halaman admin membaca file itu per potongan dan
 * mengunggahnya ke pesanan khusus.
 */
@CapacitorPlugin(name = "MakerWorld")
public class MakerWorldPlugin extends Plugin {

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url", "https://makerworld.com/");
        Intent i = new Intent(getContext(), MakerWorldActivity.class);
        i.putExtra(MakerWorldActivity.EXTRA_URL, url);
        startActivityForResult(call, i, "onResult");
    }

    @ActivityCallback
    private void onResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject o = new JSObject();
        Intent d = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && d != null && d.getStringExtra("path") != null) {
            o.put("path", d.getStringExtra("path"));
            o.put("name", d.getStringExtra("name"));
            o.put("size", d.getLongExtra("size", 0));
            o.put("page", d.getStringExtra("page"));
        } else {
            o.put("cancelled", true);
        }
        call.resolve(o);
    }

    private File safeFile(String path) {
        if (path == null) return null;
        try {
            File dir = MakerWorldActivity.outDir(getContext()).getCanonicalFile();
            File f = new File(path).getCanonicalFile();
            if (!f.getPath().startsWith(dir.getPath() + File.separator)) return null;
            return f;
        } catch (Exception e) {
            return null;
        }
    }

    @PluginMethod
    public void read(PluginCall call) {
        final File f = safeFile(call.getString("path"));
        if (f == null || !f.exists()) { call.reject("File tidak ditemukan"); return; }
        final long offset = Math.max(0, call.getData().optLong("offset", 0));
        final int length = (int) Math.max(1, Math.min(4L << 20, call.getData().optLong("length", 1L << 20)));
        new Thread(() -> {
            try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
                long size = raf.length();
                byte[] buf = new byte[(int) Math.max(0, Math.min(length, size - offset))];
                raf.seek(offset);
                raf.readFully(buf);
                JSObject o = new JSObject();
                o.put("data", Base64.encodeToString(buf, Base64.NO_WRAP));
                o.put("size", size);
                o.put("eof", offset + buf.length >= size);
                call.resolve(o);
            } catch (Exception e) {
                call.reject("Gagal membaca file: " + e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        File f = safeFile(call.getString("path"));
        if (f != null) f.delete();
        call.resolve();
    }
}
