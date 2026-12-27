adb root; sleep 3; adb wait-for-device
P=com.fakecuan.divaskate; mkdir -p rel
adb install uji/rilis116.apk; adb shell pm grant $P android.permission.POST_NOTIFICATIONS
sleep 45; adb logcat -G 16M; adb logcat -c
timeout 900 node uji/emu.js
adb logcat -d -b crash | tail -40 | sed 's/^/##CRASH /'; adb logcat -d -b events | grep -E 'divaskate' | grep -E 'am_|wm_' | head -40 | cut -c1-200 | sed 's/^/##EV /'; exit 0
