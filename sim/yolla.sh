for f in "$SONUC"/*.jpg "$SONUC"/*.png; do [ -f "$f" ] && sips -Z 1400 "$f" > /dev/null 2>&1; done
cd "$SONUC" && rm -rf .git && git init -q . && git add -A
git -c user.name=sim -c user.email=sim@example.invalid commit -q -m "sonuc ${GITHUB_SHA}" --allow-empty
git push -q --force "https://x-access-token:${ANAHTAR}@github.com/${GITHUB_REPOSITORY}.git" "HEAD:refs/heads/$DAL"
