. sim/ortak.sh iPhone-17-Pro
ac; sleep 25; cek 00-acilis
xcrun simctl io $UDID recordVideo --codec h264 --force "$SONUC/plus.mp4" > "$SONUC/kayit.txt" 2>&1 & V=$!
for i in $(seq 1 40); do grep -q "Recording started" "$SONUC/kayit.txt" && break; sleep 0.5; done; yaz "kayit basladi"; sleep 3
ver plus; sleep 24; ver kapat; sleep 2; ver plus; sleep 7; ver kapat; sleep 2
kill -INT $V; wait $V; yaz "kayit bitti"
ver hata; sleep 2; ver plus; sleep 3; cek 13-hata; ver yukleniyor; sleep 2; cek 12-yukleniyor; ver hazir; sleep 2; ver kapat; sleep 2
ver uye; sleep 1; ver plus; sleep 3; cek 10-uye; ver kapat; sleep 2; ver uyeDegil; sleep 1
ver karanlik; sleep 7; ver plus; sleep 3; cek 30-k-plan; ver uye; sleep 2; cek 34-k-uye
exit 0
