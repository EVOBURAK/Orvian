# Uygulamayı simülatörde açar, sürücüye komut verir ve ekranları çeker.
K=dev.evocorp.orvian
python3 sim/sunucu.py & SRV=$!
xcrun simctl list devices available > "$SONUC/cihazlar.txt"
UDID=$(xcrun simctl list devices available -j | python3 -c "
import json,sys
d=[x for r in json.load(sys.stdin)['devices'].values() for x in r]
for ad in ('iPhone 17 Pro','iPhone 17','iPhone 16 Pro','iPhone 16'):
    for x in d:
        if x['name']==ad: print(x['udid']); sys.exit()
print(d[0]['udid'])")
xcrun simctl boot $UDID; xcrun simctl bootstatus $UDID -b > /dev/null
xcrun simctl status_bar $UDID override --time 9:41 --batteryState charged --batteryLevel 100 || true
xcrun simctl location $UDID set 38.6191,27.4289 || true
xcrun simctl install $UDID "$(ls -d "$UYGULAMA"/*.app | head -1)"
xcrun simctl privacy $UDID grant location $K || true
cek() { xcrun simctl io $UDID screenshot --type=jpeg "$SONUC/$1.jpg" > /dev/null 2>&1; }
ver() { curl -s "http://127.0.0.1:9999/ver/$1" > /dev/null; }
xcrun simctl launch --console-pty $UDID $K > "$SONUC/uygulama.log" 2>&1 &
sleep 20; cek 00-acilis
xcrun simctl io $UDID recordVideo --codec h264 --force "$SONUC/plus.mp4" > /dev/null 2>&1 & V=$!
sleep 2; ver plus; sleep 1.2; cek 01-plus-ilk; sleep 2.5; cek 02-plan; sleep 4.6; cek 03-garaj; sleep 4.6; cek 04-harita; sleep 4.6; cek 05-yol; sleep 5; cek 06-tur-sonu
kill -INT $V; wait $V
ver kapat; sleep 1.5; cek 07-kapandi
ver uye; sleep 1; ver plus; sleep 3; cek 10-uye
ver uyeDegil; sleep 3; cek 11-uyelik-bitti
ver yukleniyor; sleep 2; cek 12-yukleniyor; ver hata; sleep 2; cek 13-hata; ver yakinda; sleep 2; cek 14-yakinda; ver hazir; sleep 3; cek 15-hazir
ver denemeYok; sleep 1; ver kapat; sleep 1.5; ver garaj; sleep 3; cek 16-deneme-yok-garaj; ver kapat; sleep 1.5
ver pencere; sleep 5; cek 20-pencerede; ver kapat; sleep 2
ver sinir; sleep 2; cek 21-sinir; ver kapat; sleep 2
ver karanlik; sleep 7; ver plus; sleep 3; cek 30-k-plan; sleep 4.6; cek 31-k-garaj; sleep 4.6; cek 32-k-harita; sleep 4.6; cek 33-k-yol
ver uye; sleep 2; cek 34-k-uye; ver uyeDegil; sleep 1; ver kapat; sleep 1.5; ver aydinlik; sleep 7
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
ver plus; sleep 2
xcrun simctl io $UDID recordVideo --codec h264 --force "$SONUC/dokunma.mp4" > /dev/null 2>&1 & V=$!
(cd "$SONUC" && timeout_bin=$(command -v gtimeout || true); ${timeout_bin:+$timeout_bin 400} maestro --device $UDID test "$GITHUB_WORKSPACE/sim/dokun.yaml" > maestro.log 2>&1)
kill -INT $V; wait $V
cek 99-son
kill $SRV; ls -la "$SONUC"
for f in "$SONUC"/*.jpg "$SONUC"/*.png; do [ -f "$f" ] && sips -Z 1400 "$f" > /dev/null 2>&1; done
exit 0
