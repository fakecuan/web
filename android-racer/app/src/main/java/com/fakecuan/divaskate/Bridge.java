package com.fakecuan.divaskate;

import android.content.Context;
import android.webkit.JavascriptInterface;

/** Dipanggil dari game (window.DivaApp) untuk sesi akun & notifikasi. */
public class Bridge {
    final Context c;
    final MainActivity act;
    Bridge(MainActivity a) { this.c = a.getApplicationContext(); this.act = a; }

    @JavascriptInterface public void setSession(String name, String token) {
        Notif.prefs(c).edit().putString("name", name).putString("token", token).apply();
        NotifJob.schedule(c);
    }
    @JavascriptInterface public void clearSession() {
        Notif.prefs(c).edit().remove("name").remove("token").apply();
    }
    @JavascriptInterface public void notify(String key, String title, String body, String kind, String sender) {
        Notif.show(c, key, title, body, kind, sender);
    }
    @JavascriptInterface public int version() { return 5; }
    /** Game minta isi terbaru dicek sekarang (dipanggil saat kembali ke game dan di layar MEMPERBARUI GAME). */
    @JavascriptInterface public void cekIsi() { act.runOnUiThread(act::cekIsi); }
    /** Data lama (localStorage alamat web lama) untuk dipindahkan sekali ke game tertanam. */
    @JavascriptInterface public String takeMigration() {
        android.content.SharedPreferences p = c.getSharedPreferences("migrasi", 0);
        String d = p.getString("data", "");
        if (!d.isEmpty()) p.edit().remove("data").putBoolean("imported", true).apply();
        return d;
    }
    /** Sesi akun yang tersimpan di aplikasi (untuk memulihkan login setelah game pindah ke aset tertanam). */
    @JavascriptInterface public String savedSession() {
        android.content.SharedPreferences p = Notif.prefs(c);
        String n = p.getString("name", null), t = p.getString("token", null);
        if (n == null || t == null) return "";
        try { return new org.json.JSONObject().put("name", n).put("token", t).toString(); } catch (Exception e) { return ""; }
    }
    /** Login Google bawaan Android (Credential Manager). Hasil dikirim ke window.__divaGoogleResult(token, err). */
    @JavascriptInterface public void googleSignIn(String webClientId) { act.googleSignIn(webClientId); }
}
