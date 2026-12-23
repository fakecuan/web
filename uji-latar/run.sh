set -x
node uji-latar/srv.js "$PWD/situs" & node uji-latar/mockdrive.js 8801 &
curl -sfL -o lama.apk https://github.com/fakecuan/web/releases/download/diva-skinsuit-latest/DivaSkateSkinsuit.apk
adb install lama.apk; adb root; sleep 3; adb wait-for-device; adb shell am start -n com.fakecuan.divaskinsuit/.MainActivity; sleep 8
adb shell 'echo data-lama > /data/data/com.fakecuan.divaskinsuit/files/tanda; ls /data/data/com.fakecuan.divaskinsuit'
adb install -r uji.apk && echo "##OK   pasang menimpa APK 1.8" || echo "##FAIL pasang menimpa"
adb shell cat /data/data/com.fakecuan.divaskinsuit/files/tanda | grep -q data-lama && echo "##OK   data lama tetap ada" || echo "##FAIL data hilang"
adb shell dumpsys package com.fakecuan.divaskinsuit | grep versionName
adb shell am force-stop com.fakecuan.divaskinsuit
adb unroot; sleep 3; adb wait-for-device
adb reverse tcp:8765 tcp:8765; adb reverse tcp:8801 tcp:8801
timeout 1500 node uji-latar/emu.js
exit 0
