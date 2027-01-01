# Uygulamayı simülatörde açar, sürücüye komut verir ve ekranları çeker.
K=dev.evocorp.orvian
nohup python3 sim/sunucu.py > /dev/null 2>&1 &
xcrun simctl list devices available > "$SONUC/cihazlar.txt"
UDID=$(xcrun simctl list devices available -j | python3 -c "
import json,sys
d=[x for r in json.load(sys.stdin)['devices'].values() for x in r]
for ad in ('iPhone 17 Pro','iPhone 17','iPhone 16 Pro','iPhone 16'):
    for x in d:
        if x['name']==ad: print(x['udid']); sys.exit()
print(d[0]['udid'])")
echo $UDID > "$SONUC/udid.txt"; xcrun simctl boot $UDID; xcrun simctl bootstatus $UDID -b > /dev/null
xcrun simctl status_bar $UDID override --time 9:41 --batteryState charged --batteryLevel 100 || true
xcrun simctl location $UDID set 38.6191,27.4289 || true
xcrun simctl install $UDID "$(ls -d "$UYGULAMA"/*.app | head -1)"
xcrun simctl privacy $UDID grant location $K || true
cek() { xcrun simctl io $UDID screenshot --type=jpeg "$SONUC/$1.jpg" > /dev/null 2>&1; }
ver() { curl -s "http://127.0.0.1:9999/ver/$1" > /dev/null; }
xcrun simctl launch $UDID $K
sleep 20; cek 00-acilis
xcrun simctl io $UDID recordVideo --codec h264 --force "$SONUC/plus.mp4" > /dev/null 2>&1 & V=$!
sleep 2; ver plus; sleep 1.2; cek 01-plus-ilk; sleep 2.5; cek 02-plan; sleep 4.6; cek 03-garaj; sleep 4.6; cek 04-harita; sleep 4.6; cek 05-yol; sleep 5; cek 06-tur-sonu
kill -INT $V; wait $V
ver kapat; sleep 1.5; cek 07-kapandi
ver uye; sleep 1; ver plus; sleep 3; cek 10-uye
ver uyeDegil; sleep 3; cek 11-uyelik-bitti
ver yukleniyor; sleep 2; cek 12-yukleniyor; ver hata; sleep 2; cek 13-hata; ver yakinda; sleep 2; cek 14-yakinda; ver hazir; sleep 3; cek 15-hazir
ver lpgYok; sleep 1; ver denemeYok; sleep 1; ver kapat; sleep 1.5; ver garaj; sleep 3; cek 16-deneme-yok-garaj; ver kapat; sleep 1.5
ver pencere; sleep 5; cek 20-pencerede; ver kapat; sleep 2
ver sinir; sleep 2; cek 21-sinir; ver kapat; sleep 2
ver karanlik; sleep 7; ver plus; sleep 3; cek 30-k-plan; sleep 4.6; cek 31-k-garaj; sleep 4.6; cek 32-k-harita; sleep 4.6; cek 33-k-yol
ver uye; sleep 2; cek 34-k-uye; ver uyeDegil; sleep 1; ver kapat; sleep 1.5; ver aydinlik; sleep 7

# Küçük telefon
KUCUK=$(xcrun simctl create kucuk com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation) && {
  ver kapat; xcrun simctl terminate $UDID $K
  xcrun simctl boot $KUCUK; xcrun simctl bootstatus $KUCUK -b > /dev/null; xcrun simctl install $KUCUK "$(ls -d "$UYGULAMA"/*.app | head -1)"; xcrun simctl privacy $KUCUK grant location $K || true
  xcrun simctl launch $KUCUK $K; sleep 20; ver plus; sleep 3
  xcrun simctl io $KUCUK screenshot --type=jpeg "$SONUC/40-kucuk.jpg" > /dev/null 2>&1
  ver uye; sleep 2; xcrun simctl io $KUCUK screenshot --type=jpeg "$SONUC/41-kucuk-uye.jpg" > /dev/null 2>&1
  xcrun simctl shutdown $KUCUK; }
ls -la "$SONUC"
exit 0
