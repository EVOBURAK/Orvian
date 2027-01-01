# Ortak: simülatörü açar, uygulamayı Türkçe başlatır. $1 = cihaz türü
K=dev.evocorp.orvian
damga() { python3 -c 'import time;print("%.1f"%time.time())'; }
yaz() { echo "$(damga) $*" >> "$SONUC/zaman.txt"; }
ver() { curl -s "http://127.0.0.1:9999/ver/$1" > /dev/null; yaz "ver $1"; }
cek() { yaz "cek $1 basla"; xcrun simctl io $UDID screenshot --type=jpeg "$SONUC/$1.jpg" > /dev/null 2>&1; yaz "cek $1 bitti"; }
ac() { xcrun simctl launch $UDID $K -AppleLanguages "(tr)" -AppleLocale tr_TR; yaz acildi; }
nohup python3 sim/sunucu.py > /dev/null 2>&1 &
RT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys; print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r['platform']=='iOS' and r['isAvailable']][-1])")
UDID=$(xcrun simctl create deneme "com.apple.CoreSimulator.SimDeviceType.$1" "$RT") || { xcrun simctl list devicetypes; exit 1; }
xcrun simctl boot $UDID; xcrun simctl bootstatus $UDID -b > /dev/null; yaz "simulator hazir $1 $RT"
xcrun simctl status_bar $UDID override --time 9:41 --batteryState charged --batteryLevel 100 || true
xcrun simctl location $UDID set 38.6191,27.4289 || true
xcrun simctl install $UDID "$(ls -d "$UYGULAMA"/*.app | head -1)"
xcrun simctl privacy $UDID grant location $K || true
