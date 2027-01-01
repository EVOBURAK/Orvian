. sim/ortak.sh iPhone-17-Pro
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=420000
ac; sleep 25; ver plus; sleep 4; cek 00-once
xcrun simctl io $UDID recordVideo --codec hevc --force "$SONUC/dokunma.mp4" > "$SONUC/kayit.txt" 2>&1 & V=$!
(cd "$SONUC" && perl -e 'alarm shift; exec @ARGV' 420 maestro --device $UDID test "$GITHUB_WORKSPACE/sim/dokun.yaml" > maestro.log 2>&1); yaz "maestro $?"
kill -INT $V; sleep 5; cek 99-son
exit 0
