adb root; sleep 3; adb wait-for-device
P=com.fakecuan.divaskate; mkdir -p rel
adb install baru.apk; adb shell pm grant $P android.permission.POST_NOTIFICATIONS
sleep 30
timeout 1500 node uji/emu.js
adb logcat -d -b crash | tail -20 | sed 's/^/##CRASH /'; exit 0
