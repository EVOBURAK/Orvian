. sim/ortak.sh iPhone-17-Pro
ac; sleep 25; cek 00-acilis
xcrun simctl io $UDID recordVideo --codec h264 --force "$SONUC/pencere.mp4" > "$SONUC/kayit.txt" 2>&1 & V=$!
for i in $(seq 1 40); do grep -q "Recording started" "$SONUC/kayit.txt" && break; sleep 0.5; done; yaz "kayit basladi"; sleep 2
ver plus; sleep 3; ver ayrinti; sleep 3; ver ayrintiKapat; sleep 3; ver ayrinti; sleep 3; ver ayrintiKapat; sleep 3; ver kapat; sleep 2
kill -INT $V; wait $V; yaz "kayit bitti"
exit 0
