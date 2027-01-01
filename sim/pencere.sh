. sim/ortak.sh iPhone-17-Pro
ac; sleep 25; cek 00-acilis
xcrun simctl io $UDID recordVideo --codec h264 --force "$SONUC/pencere.mp4" > "$SONUC/kayit.txt" 2>&1 & V=$!
for i in $(seq 1 40); do grep -q "Recording started" "$SONUC/kayit.txt" && break; sleep 0.5; done; yaz "kayit basladi"; sleep 2
ver plus; sleep 3; ver ayrinti; sleep 3; ver kapat; sleep 2; ver ayrintiKapat; sleep 2
ver kosul; sleep 3; ver kosulKapat; sleep 2; ver satinal; sleep 5; ver kapat; sleep 3; ver kapat; sleep 3
ver uyeDegil; sleep 1; ver plus; sleep 3; ver kapat; sleep 2
kill -INT $V; wait $V; yaz "kayit bitti"
ver plus; sleep 3; ver ayrinti; sleep 2.5; cek 50-ayrinti; ver ayrintiKapat; sleep 2; ver kosul; sleep 2.5; cek 51-kosul; ver kosulKapat; sleep 2; ver satinal; sleep 4; cek 52-hosgeldin
exit 0
