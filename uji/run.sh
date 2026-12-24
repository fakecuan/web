nohup node uji/srv.js "$PWD/situs" >/dev/null 2>&1 & S1=$!
nohup node uji/mockdrive.js 8801 >/dev/null 2>&1 & S2=$!
adb root; sleep 3; adb wait-for-device
curl -sfL -o rilis.apk https://github.com/fakecuan/web/releases/download/diva-skinsuit-latest/DivaSkateSkinsuit.apk
adb install rilis.apk; adb shell am start -n com.fakecuan.divaskinsuit/.MainActivity; sleep 8
adb install -r asli.apk && echo "##OK   APK 1.10 asli terpasang menimpa rilis sekarang" || echo "##FAIL menimpa rilis"
adb install -r dasar.apk
adb reverse tcp:8765 tcp:8765; adb reverse tcp:8801 tcp:8801
sleep 30; timeout 840 node uji/emu.js
kill $S1 $S2; exit 0
