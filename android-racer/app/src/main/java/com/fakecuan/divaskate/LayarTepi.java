package com.fakecuan.divaskate;

import android.annotation.TargetApi;
import android.graphics.Insets;
import android.os.Build;
import android.view.DisplayCutout;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.WebView;

/**
 * Jarak untuk kamera depan (poni layar). Dulu aplikasi memberi jarak lalu halaman game memberi jarak
 * lagi lewat env(safe-area-inset-*), jadi ruang kosong di atas dobel dan muncul pita hitam.
 * Sekarang jarak hanya diberikan sekali:
 * - WebView 136+: tepi atas digambar penuh oleh game, dan game sendiri yang memberi jarak.
 * - WebView lebih lama: aplikasi yang memberi jarak, dan game diberi tahu jaraknya sudah nol.
 * Sisi kiri, kanan dan bawah selalu dijaga aplikasi.
 */
final class LayarTepi {
    static final int WEBVIEW_MIN = 136;

    private LayarTepi() { }

    static void pasang(View root) {
        final boolean penuh = versi() >= WEBVIEW_MIN;
        root.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) return atur30(v, in, penuh);
            if (Build.VERSION.SDK_INT >= 28 && in.getDisplayCutout() != null) {
                DisplayCutout c = in.getDisplayCutout();
                v.setPadding(c.getSafeInsetLeft(), c.getSafeInsetTop(), c.getSafeInsetRight(), c.getSafeInsetBottom());
                return in.consumeDisplayCutout();
            }
            v.setPadding(0, 0, 0, 0);
            return in;
        });
    }

    @TargetApi(30)
    static WindowInsets atur30(View v, WindowInsets in, boolean penuh) {
        Insets c = in.getInsets(WindowInsets.Type.displayCutout());
        int atas = penuh ? c.top : 0;
        v.setPadding(c.left, c.top - atas, c.right, c.bottom);
        // bilah status dan navigasi disembunyikan (layar penuh), jadi hanya poni atas yang diteruskan; papan ketik tetap diteruskan
        WindowInsets.Builder b = new WindowInsets.Builder(in);
        if (atas == 0 || c.left + c.right + c.bottom > 0) b.setDisplayCutout(null);
        return b.setInsets(WindowInsets.Type.systemBars(), Insets.NONE)
            .setInsets(WindowInsets.Type.displayCutout(), Insets.of(0, atas, 0, 0)).build();
    }

    static int versi() {
        try {
            android.content.pm.PackageInfo p = WebView.getCurrentWebViewPackage();
            return p == null || p.versionName == null ? 0 : Integer.parseInt(p.versionName.split("\\.")[0].trim());
        } catch (Exception e) { return 0; }
    }
}
