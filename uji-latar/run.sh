set -x
nohup node uji-latar/srv.js "$PWD/situs" >/dev/null 2>&1 & S1=$!
nohup node uji-latar/mockdrive.js 8801 sseditor/pola/7S-lengan-pendek.zprj >/dev/null 2>&1 & S2=$!
curl -sfL -o lama.apk https://github.com/fakecuan/web/releases/download/diva-skinsuit-latest/DivaSkateSkinsuit.apk
adb install lama.apk; adb root; sleep 3; adb wait-for-device; adb shell am start -n com.fakecuan.divaskinsuit/.MainActivity; sleep 8
adb shell 'mkdir -p /data/data/com.fakecuan.divaskinsuit/files; echo data-lama > /data/data/com.fakecuan.divaskinsuit/files/tanda; ls /data/data/com.fakecuan.divaskinsuit'
adb install -r uji.apk && echo "##OK   pasang menimpa APK 1.10" || echo "##FAIL pasang menimpa"
adb shell cat /data/data/com.fakecuan.divaskinsuit/files/tanda | grep -q data-lama && echo "##OK   data lama tetap ada" || echo "##FAIL data hilang"
adb shell dumpsys package com.fakecuan.divaskinsuit | grep versionName
adb shell am force-stop com.fakecuan.divaskinsuit
sleep 90; adb unroot; sleep 3; adb wait-for-device
adb reverse tcp:8765 tcp:8765; adb reverse tcp:8801 tcp:8801
timeout 540 node uji-latar/emu2.js
kill $S1 $S2; exit 0
