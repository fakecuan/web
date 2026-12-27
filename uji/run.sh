adb root; sleep 3; adb wait-for-device
P=com.fakecuan.divaskate; mkdir -p rel
adb install uji/rilis116.apk; adb shell pm grant $P android.permission.POST_NOTIFICATIONS
timeout 900 node uji/emu.js; exit 0
