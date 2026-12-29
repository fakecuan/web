package com.fakecuan.divaskate;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;

/**
 * Kabar dari pemasang Android. Selama UpdateActivity terbuka, kabarnya diteruskan ke sana. Saat pemasangan berhasil
 * aplikasi lama sudah ditutup Android, jadi yang tampil adalah notifikasi untuk membukanya lagi.
 */
public class UpdateReceiver extends BroadcastReceiver {
    static final String STATUS = "com.fakecuan.divaskate.UPDATE_STATUS";

    @Override
    public void onReceive(Context c, Intent i) {
        boolean ok = Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction());
        if (STATUS.equals(i.getAction())) {
            int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            ok = s == PackageInstaller.STATUS_SUCCESS;
            UpdateActivity a = UpdateActivity.self;
            if (!ok) {
                if (a != null) a.onStatus(s, i);
                return;
            }
        }
        if (!ok) return;
        SharedPreferences sp = c.getSharedPreferences(UpdateCheck.PREFS, Context.MODE_PRIVATE);
        if (!sp.getBoolean("memasang", false)) return; // dipasang manual, bukan dari dalam aplikasi
        sp.edit().putBoolean("memasang", false).commit();
        UpdateCheck.note(c, "Diva Skate sudah diperbarui ke " + UpdateCheck.name(c), "Ketuk untuk membukanya lagi. Avatar dan akunmu tetap ada.",
                new Intent(c, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER));
    }
}
