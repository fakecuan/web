package com.fakecuan.divaskate;

import android.content.Intent;
import android.net.Uri;

/** Update untuk APK dari GitHub Releases: diunduh dan dipasang dari dalam aplikasi, caranya sama seperti Divcut. */
final class Pembaruan {
    /** nama aplikasi di user agent; kartu "Versi aplikasi ... tersedia" di Kabar membacanya */
    static final String UA = "DivaSkateApp/";

    static void mulai(MainActivity a) { UpdateCheck.run(a); }

    /** Link APK di dalam game (tombol UPDATE APLIKASI di Kabar) membuka layar update, bukan browser. */
    static boolean tautan(MainActivity a, Uri u) {
        if (!(UpdateCheck.REL + UpdateCheck.APK).equals(String.valueOf(u))) return false;
        a.startActivity(new Intent(a, UpdateActivity.class));
        return true;
    }

    private Pembaruan() { }
}
