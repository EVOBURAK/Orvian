(brew install facebook/fb/idb-companion && python3 -m venv "$HOME/v" && "$HOME/v/bin/pip" -q install fb-idb) > "$SONUC/idb-kurulum.log" 2>&1
. sim/ortak.sh iPhone-17-Pro
I="$HOME/v/bin/idb"
bas() { yaz "bas $1 $2,$3"; $I ui tap --udid $UDID $2 $3 >> "$SONUC/idb.log" 2>&1; sleep 1.5; cek "$1"; }
ac; sleep 25; cek 00-acilis; $I connect $UDID >> "$SONUC/idb.log" 2>&1; ver plus; sleep 2
bas 01-tarih 201 358; bas 02-aylik 285 632; bas 03-harita 245 526
yaz kaydir; $I ui swipe --udid $UDID --duration 0.25 340 260 60 260 >> "$SONUC/idb.log" 2>&1; sleep 1.5; cek 04-kaydir
yaz mercek; $I ui swipe --udid $UDID --duration 0.9 338 526 80 526 >> "$SONUC/idb.log" 2>&1; sleep 1.5; cek 05-mercek
bas 06-ayrinti 90 815; bas 07-ayrinti-kapat 359 93; bas 08-deneme 201 718; sleep 2; cek 09-hosgeldin; bas 10-basla 201 804; bas 11-sayfa-kapat 363 92
exit 0
