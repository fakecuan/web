mkdir -p rel; nohup node uji/srv.js "$PWD/rel" >/dev/null 2>&1 & S1=$!
adb root; sleep 3; adb wait-for-device; sleep 30
P=com.fakecuan.divaskate
case "$GR" in
 a|b) adb install dasar.apk;;
 r) adb install uji/rilis117.apk;;
 q) curl -sfL -o rilis.apk https://github.com/fakecuan/web/releases/download/diva-skate-latest/DivaSkate.apk; adb install rilis.apk;;
 n) adb install uji/rilis117.apk; adb shell pm grant $P android.permission.POST_NOTIFICATIONS; adb shell am start -n $P/.MainActivity; sleep 25
    adb install -r asli.apk && echo "##OK   1.18 terpasang menimpa rilis 1.17" || echo "##FAIL menimpa rilis";;
 *) adb install baru.apk;;
esac
adb shell pm grant $P android.permission.POST_NOTIFICATIONS; adb reverse tcp:8765 tcp:8765
timeout 1500 node uji/emu.js
adb logcat -d -b crash | grep -i -A12 divaskate | tail -40 | sed 's/^/##CRASH /'
kill $S1; exit 0
