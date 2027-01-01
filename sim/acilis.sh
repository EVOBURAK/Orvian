. sim/ortak.sh iPhone-17-Pro
ac; sleep 30; ver yeni; sleep 6; ver kapat; sleep 2
n=0
for tur in eski yeni yeni eski eski yeni; do n=$((n+1))
  ver bos; xcrun simctl terminate $UDID $K; sleep 1; ac; sleep 18
  : > "$SONUC/kayit.txt"; xcrun simctl io $UDID recordVideo --codec h264 --force "$SONUC/$n-$tur.mp4" > "$SONUC/kayit.txt" 2>&1 & V=$!
  for i in $(seq 1 40); do grep -q "Recording started" "$SONUC/kayit.txt" && break; sleep 0.25; done; sleep 2
  ver $tur; sleep 4; kill -INT $V; wait $V; yaz "bitti $n $tur"
done
exit 0
