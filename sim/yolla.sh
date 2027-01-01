# GitHub 100 MB üstünü geri çevirir: büyük dosya gönderilmez. Hata olursa bildirim olarak yazılır.
pkill -f recordVideo; pkill -f maestro; sleep 1
for f in "$SONUC"/*.jpg "$SONUC"/*.png; do [ -f "$f" ] && sips -Z 1400 "$f" > /dev/null 2>&1; done
cd "$SONUC" && rm -rf .git && find . -type f -size +80M -delete; find . -type f -exec ls -la {} + > liste.txt
git init -q . && git add -A && git -c user.name=sim -c user.email=sim@example.invalid commit -q -m "sonuc ${GITHUB_SHA}" --allow-empty
git push -q --force "https://x-access-token:${ANAHTAR}@github.com/${GITHUB_REPOSITORY}.git" "HEAD:refs/heads/$DAL" 2> "$HOME/itme.txt" || { echo "::error::itme: $(grep -v x-access-token "$HOME/itme.txt" | tr '\n' ' ' | cut -c1-900)"; exit 1; }
