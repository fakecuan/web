mkdir -p rel; nohup node uji/srv.js "$PWD/rel" >/dev/null 2>&1 & S1=$!
adb root; sleep 3; adb wait-for-device
P=com.fakecuan.divaskate
adb install rilis.apk; adb shell pm grant $P android.permission.POST_NOTIFICATIONS
adb shell am start -n $P/.MainActivity; sleep 20
adb shell dumpsys jobscheduler | grep -E "JOB.*divaskate" | head
adb install -r asli.apk && echo "##OK   APK baru terpasang menimpa rilis sekarang" || echo "##FAIL menimpa rilis"
adb uninstall $P
if [ "$GR" = k ]; then adb install baru.apk; else adb install dasar.apk; fi
adb shell pm grant $P android.permission.POST_NOTIFICATIONS; adb reverse tcp:8765 tcp:8765
timeout 1200 node uji/emu.js
kill $S1; exit 0
