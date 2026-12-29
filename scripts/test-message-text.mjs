// Mesaj metni: link ayırma, tek başına emoji, yer, gönderi ve profil kartı, aranan kelimeyi işaretleme. Çalıştır: node --experimental-strip-types --no-warnings scripts/test-message-text.mjs
import assert from 'node:assert/strict';
import { emojiOnly, highlightParts, sharedPage, sharedSpot, snippet, splitLinks } from '../src/services/social/messageText.ts';

assert.deepEqual(splitLinks('Bak: https://orvian.app/p?ll=1,2. Güzel'), [{ text: 'Bak: ' }, { text: 'https://orvian.app/p?ll=1,2', url: 'https://orvian.app/p?ll=1,2' }, { text: '. Güzel' }]);
assert.deepEqual(splitLinks('düz yazı'), [{ text: 'düz yazı' }]);
assert.equal(splitLinks('(https://a.com/x)')[1].url, 'https://a.com/x');
for (const text of ['❤️', '😂😂', '👍🏽', '🇹🇷', '👨‍👩‍👧‍👦', '🗺️ 🏖️', '✈️⛵⭐']) assert.equal(emojiOnly(text), true, text);
for (const text of ['', 'a❤️', '😂😂😂😂', '7', 'tamam 👍', '1️⃣']) assert.equal(emojiOnly(text), false, text);

const parse = (url) => {
  const match = /^https:\/\/orvian\.app(\/[^?]*)\??(.*)$/.exec(url);
  return match ? { path: match[1], params: new Map(match[2].split('&').map((pair) => pair.split('=').map(decodeURIComponent))) } : null;
};
const image = 'https://commons.wikimedia.org/wiki/Special:FilePath/Hagia Sophia.jpg';
const link = 'https://orvian.app/p?ll=41.0085,28.98&n=Ayasofya&s=' + encodeURIComponent('Fatih, İstanbul') + '&i=' + encodeURIComponent(image);
assert.deepEqual(sharedSpot('📍 Ayasofya\n' + link, parse), { kind: 'place', url: link, name: 'Ayasofya', detail: 'Fatih, İstanbul', image: image + '?width=640',
  point: { latitude: 41.0085, longitude: 28.98 }, note: '' });
assert.equal(sharedSpot('Yarın burası olsun mu? ' + link, parse).note, 'Yarın burası olsun mu?');
assert.equal(sharedSpot('https://orvian.app/r?to=38.4,27.1&n=Kordon', parse).kind, 'route');
assert.equal(sharedSpot('https://orvian.app/p?ll=41,28&i=' + encodeURIComponent('https://kotu.example/iz.gif'), parse).image, undefined, 'yabancı görsel yüklenmez');
assert.equal(sharedSpot('https://orvian.app/p?ll=abc', parse), undefined);
assert.equal(sharedSpot('https://baska.site/p?ll=1,2', parse), undefined);

assert.deepEqual(sharedPage('Şuna bak https://orvian.app/s/ab12cd34ef', parse), { kind: 'post', url: 'https://orvian.app/s/ab12cd34ef', id: 'ab12cd34ef', note: 'Şuna bak' });
assert.deepEqual(sharedPage('https://orvian.app/u/elifkaya', parse), { kind: 'profile', url: 'https://orvian.app/u/elifkaya', handle: 'elifkaya', note: '' });
assert.equal(sharedPage('https://baska.site/s/ab12cd34ef', parse), undefined);
assert.equal(sharedPage('https://orvian.app/gizlilik', parse), undefined);
assert.equal(sharedPage(link, parse), undefined, 'yer linki yer kartıdır');

const marked = (text, query) => highlightParts(text, query).map((part) => (part.hit ? '[' + part.text + ']' : part.text)).join('');
assert.equal(marked('ŞİMDİ Işıklar yanıyor, ışık', 'isik'), 'ŞİMDİ [Işık]lar yanıyor, [ışık]');
assert.equal(marked('İzmir’de izmir', 'IZMIR'), '[İzmir]’de [izmir]');
assert.equal(marked('aaaa', 'aa'), '[aa][aa]');
assert.equal(marked('😀 Kale 😀 kale', 'kale'), '😀 [Kale] 😀 [kale]');
assert.equal(marked('yok', 'x'), 'yok');
assert.equal(marked('metin', '  '), 'metin');
assert.equal(snippet('Kısa kale', 'kale'), 'Kısa kale');
assert.equal(snippet('Yarın sabah erkenden buluşup hep birlikte kaleye çıkalım', 'kale'), '…hep birlikte kaleye çıkalım');
console.log('mesaj metni: tamam');
