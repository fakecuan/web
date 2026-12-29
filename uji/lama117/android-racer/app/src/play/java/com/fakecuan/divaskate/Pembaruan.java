package com.fakecuan.divaskate;

import android.content.Intent;
import android.net.Uri;

/** Versi Google Play: tidak ada cek, unduhan, atau pemasangan APK sendiri. Update hanya lewat Play Store. */
final class Pembaruan {
    /** sengaja bukan "DivaSkateApp/", supaya kartu ajakan mengunduh APK di Kabar tidak muncul */
    static final String UA = "DivaSkatePlay/";

    static void mulai(MainActivity a) { }

    /** Link APK di dalam game membuka halaman Play Store. */
    static boolean tautan(MainActivity a, Uri u) {
        if (!String.valueOf(u).endsWith("/DivaSkate.apk")) return false;
        try { a.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + a.getPackageName()))); } catch (Exception e) { }
        return true;
    }

    private Pembaruan() { }
}
