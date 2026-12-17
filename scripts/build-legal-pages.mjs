// Uygulama içi hukuki metinlerden (src/data/legal.ts) sunucunun yayınladığı web sayfalarını üretir:
// /gizlilik (/privacy), /kosullar (/terms), /kvkk, /destek (/support). App Store Connect'teki Gizlilik ve Destek adresleri bunlar.
// Çalıştır: node --experimental-strip-types scripts/build-legal-pages.mjs  → server/api/legalPages.js (sonra sunucuyu yeniden yayınla)
import { writeFileSync } from 'node:fs';
import { legalContact, legalDocuments, legalUpdated } from '../src/data/legal.ts';

const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const nav = [['/kosullar', 'Kullanım Koşulları'], ['/gizlilik', 'Gizlilik Politikası'], ['/kvkk', 'KVKK Aydınlatma Metni'], ['/destek', 'Destek']];

function shell(path, title, inner) {
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · Orvian</title><meta name="description" content="Orvian ${escape(title)}">
<style>
:root{--ink:#0F2A5C;--body:#2B3340;--muted:#5F6673;--line:#E4DED2;--accent:#1F4FB8;--bg:#FAF7F0;--card:#FFFFFF}
@media (prefers-color-scheme:dark){:root{--ink:#EEF2FA;--body:#D3D8E2;--muted:#9AA3B2;--line:#2A3242;--accent:#8FB0F5;--bg:#0E131D;--card:#151B27}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--body);font:17px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:740px;margin:0 auto;padding:40px 22px 80px}
.brand{font-weight:800;letter-spacing:.08em;color:var(--accent);font-size:14px;margin:0 0 18px}
h1{color:var(--ink);font-size:34px;line-height:1.15;margin:0 0 8px;letter-spacing:-.01em}
h2{color:var(--ink);font-size:20px;margin:30px 0 6px}
.meta{color:var(--muted);font-size:15px;margin:0 0 18px}
nav{display:flex;flex-wrap:wrap;gap:8px 18px;margin:0 0 26px;font-size:15px}
nav a{color:var(--accent);text-decoration:none;font-weight:600}nav a[aria-current]{color:var(--ink)}
.summary{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px 18px;margin:0 0 8px}
.summary b{display:block;color:var(--ink);margin-bottom:4px}
a{color:var(--accent)}footer{margin-top:44px;padding-top:18px;border-top:1px solid var(--line);color:var(--muted);font-size:14px}
</style></head><body><main>
<p class="brand">ORVIAN</p>
<nav>${nav.map(([href, label]) => `<a href="${href}"${href === path ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
${inner}
<footer>Orvian · Evo Corp · <a href="mailto:${legalContact}">${legalContact}</a></footer>
</main></body></html>`;
}

function documentPage(path, kind) {
  const doc = legalDocuments[kind];
  return shell(path, doc.title, `<h1>${escape(doc.title)}</h1><p class="meta">Yürürlük tarihi: ${escape(legalUpdated)}</p>
<div class="summary"><b>Kısaca</b>${escape(doc.summary)}</div>
${doc.sections.map((section) => `<h2>${escape(section.title)}</h2>${section.paragraphs.map((text) => `<p>${escape(text)}</p>`).join('')}`).join('\n')}`);
}

const support = shell('/destek', 'Destek', `<h1>Destek</h1><p class="meta">Orvian ile ilgili her soru, öneri ve şikâyet için bize yaz; en geç 2 iş günü içinde dönüyoruz.</p>
<div class="summary"><b>İletişim</b><a href="mailto:${legalContact}">${legalContact}</a></div>
<h2>Hesabımı nasıl silerim?</h2><p>Uygulamada Profil › Ayarlar › Hesap ve profil › Hesabı sil. Hesabın, topluluk profilin, gönderilerin, yorumların, mesajların ve bulut yedeğin kalıcı olarak silinir. Uygulamaya erişemiyorsan hesabının e-posta adresinden ${legalContact} adresine yaz.</p>
<h2>Uygunsuz bir içerik ya da kullanıcıyı nasıl bildiririm?</h2><p>Gönderinin, yorumun ya da profilin menüsünden “Şikâyet et” ve “Engelle”yi kullan. Şikâyetler en geç 24 saat içinde incelenir. Acil durumlarda ${legalContact} adresine de yazabilirsin.</p>
<h2>Orvian Plus aboneliğimi nasıl iptal ederim?</h2><p>iPhone’da Ayarlar › [adın] › Abonelikler › Orvian bölümünden. Abonelik dönem bitmeden en az 24 saat önce iptal edilmezse kendiliğinden yenilenir. İadeleri Apple yönetir: <a href="https://reportaproblem.apple.com">reportaproblem.apple.com</a>.</p>
<h2>Satın aldığım Plus görünmüyor</h2><p>Orvian Plus sayfasında “Satın alımları geri yükle”ye dokun. Aynı Apple Kimliği ile giriş yapmış olman gerekir.</p>
<h2>Verilerimi nasıl indiririm?</h2><p>Ayarlar › Verilerim ve gizlilik › Verilerimi dışa aktar. Kişisel verilerinle ilgili haklarını <a href="/kvkk">KVKK Aydınlatma Metni</a>’nde bulabilirsin.</p>
<h2>Harita ya da rota hatalı</h2><p>Harita ve yer verisi OpenStreetMap katkıcılarından gelir ve hata içerebilir. Navigasyon yalnızca yardımcıdır; her zaman trafik kurallarına ve tabelalara uy. Hatalı yeri ya da rotayı bize yazarsan düzeltiriz.</p>`);

const pages = {
  '/gizlilik': documentPage('/gizlilik', 'privacy'),
  '/kosullar': documentPage('/kosullar', 'terms'),
  '/kvkk': documentPage('/kvkk', 'kvkk'),
  '/destek': support,
};
const aliases = { '/privacy': '/gizlilik', '/terms': '/kosullar', '/support': '/destek', '/aydinlatma': '/kvkk' };

const out = `// ÜRETİLMİŞ DOSYA — elle düzenleme. Kaynak: src/data/legal.ts · Üretici: scripts/build-legal-pages.mjs
export const legalPageAliases = ${JSON.stringify(aliases)};
export const legalPages = ${JSON.stringify(pages)};
`;
writeFileSync(new URL('../server/api/legalPages.js', import.meta.url), out);
console.log('legalPages.js:', Object.keys(pages).join(', '), Math.round(out.length / 1024) + ' KB');
