# Gerçek dokunma: Maestro sekmelere, planlara ve bağlantılara basar.
K=dev.evocorp.orvian; UDID=$(cat "$SONUC/udid.txt")
ver() { curl -s "http://127.0.0.1:9999/ver/$1" > /dev/null; }
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=180000
curl -s "http://127.0.0.1:9999/komut" > /dev/null || (nohup python3 sim/sunucu.py > /dev/null 2>&1 & sleep 1)
xcrun simctl launch $UDID $K; sleep 15; ver aydinlik; sleep 5; ver uyeDegil; sleep 1; ver plus; sleep 3
xcrun simctl io $UDID recordVideo --codec h264 --force "$SONUC/dokunma.mp4" > /dev/null 2>&1 & V=$!
(cd "$SONUC" && perl -e 'alarm shift; exec @ARGV' 420 maestro --device $UDID test "$GITHUB_WORKSPACE/sim/dokun.yaml" > maestro.log 2>&1)
kill -INT $V; sleep 3
xcrun simctl io $UDID screenshot --type=jpeg "$SONUC/99-son.jpg" > /dev/null 2>&1
ls -la "$SONUC"
exit 0
