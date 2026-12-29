// Uygulama içi hukuki metinlerden (src/data/legal.ts, İngilizcesi legalEn.ts) sunucunun yayınladığı web sayfalarını üretir:
// Türkçe /gizlilik, /kosullar, /kvkk, /destek · İngilizce /privacy, /terms, /data-protection, /support.
// App Store Connect'te Türkçe sayfa Türkçe adresleri, diğer diller İngilizce adresleri kullanır.
// Çalıştır: node --experimental-strip-types scripts/build-legal-pages.mjs  → server/api/legalPages.js (sonra sunucuyu yeniden yayınla)
import { writeFileSync } from 'node:fs';
import { accountMinAge, legalAddress, legalContact, legalDocuments, legalEntity, legalUpdated } from '../src/data/legal.ts';
import { englishLegal } from '../src/data/legalEn.ts';

const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const months = { Ocak: 'January', Şubat: 'February', Mart: 'March', Nisan: 'April', Mayıs: 'May', Haziran: 'June', Temmuz: 'July', Ağustos: 'August', Eylül: 'September', Ekim: 'October', Kasım: 'November', Aralık: 'December' };
const site = {
  tr: { nav: [['/kosullar', 'Kullanım Koşulları'], ['/gizlilik', 'Gizlilik Politikası'], ['/kvkk', 'KVKK Aydınlatma Metni'], ['/destek', 'Destek']],
    documents: legalDocuments, brief: 'Kısaca', effective: 'Yürürlük tarihi: ' + legalUpdated },
  en: { nav: [['/terms', 'Terms of Use'], ['/privacy', 'Privacy Policy'], ['/data-protection', 'Data Protection Notice'], ['/support', 'Support']],
    documents: englishLegal({ contact: legalContact, entity: legalEntity, address: legalAddress, minAge: accountMinAge }),
    brief: 'In short', effective: 'Effective date: ' + legalUpdated.replace(/\p{L}+/u, (month) => { if (!months[month]) throw new Error('Ay adı tanınmadı: ' + month); return months[month]; }) },
};

function shell(lang, path, title, inner) {
  const { nav } = site[lang];
  const at = nav.findIndex(([href]) => href === path);
  const other = lang === 'tr' ? 'en' : 'tr';
  const twin = site[other].nav[at][0];
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · Orvian</title><meta name="description" content="Orvian ${escape(title)}">
<link rel="alternate" hreflang="${lang}" href="${path}"><link rel="alternate" hreflang="${other}" href="${twin}">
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
<nav>${nav.map(([href, label]) => `<a href="${href}"${href === path ? ' aria-current="page"' : ''}>${label}</a>`).join('')}<a href="${twin}" hreflang="${other}" lang="${other}">${other === 'en' ? 'English' : 'Türkçe'}</a></nav>
${inner}
<footer>Orvian · Evo Corp · <a href="mailto:${legalContact}">${legalContact}</a></footer>
</main></body></html>`;
}

function documentPage(lang, path, kind) {
  const doc = site[lang].documents[kind];
  return shell(lang, path, doc.title, `<h1>${escape(doc.title)}</h1><p class="meta">${escape(site[lang].effective)}</p>
<div class="summary"><b>${site[lang].brief}</b>${escape(doc.summary)}</div>
${doc.sections.map((section) => `<h2>${escape(section.title)}</h2>${section.paragraphs.map((text) => `<p>${escape(text)}</p>`).join('')}`).join('\n')}`);
}

const support = shell('tr', '/destek', 'Destek', `<h1>Destek</h1><p class="meta">Orvian ile ilgili her soru, öneri ve şikâyet için bize yaz; en geç 2 iş günü içinde dönüyoruz.</p>
<div class="summary"><b>İletişim</b><a href="mailto:${legalContact}">${legalContact}</a></div>
<h2>Üye olmam gerekiyor mu?</h2><p>Hayır. Keşif, harita, rota, navigasyon ve gezi planları üye olmadan çalışır. Akış, arkadaşlık, mesajlaşma, yazılı yapay zekâ yanıtları ve bulut yedeği için hesap gerekir; hesap açmak için ${accountMinAge} yaşını doldurmuş olmalısın.</p>
<h2>Orvian hangi ülkelerde çalışır?</h2><p>Harita, yerler, rotalar ve navigasyon Türkiye’yi kapsar. Uygulama 12 dilde kullanılır; sesli yol tarifi Türkçe ve İngilizcedir.</p>
<h2>Hesabımı nasıl silerim?</h2><p>Uygulamada Profil › Ayarlar › Hesap ve profil › Hesabı sil. Hesabın, topluluk profilin, gönderilerin, yorumların, mesajların ve bulut yedeğin kalıcı olarak silinir. Uygulamaya erişemiyorsan hesabının e-posta adresinden ${legalContact} adresine yaz.</p>
<h2>Uygunsuz bir içerik ya da kullanıcıyı nasıl bildiririm?</h2><p>Gönderinin, videonun, yorumun ya da profilin menüsünden “Şikâyet et” ve “Engelle”yi kullan. Özel mesajda mesaja basılı tut. Şikâyetler en geç 24 saat içinde incelenir. Acil durumlarda ${legalContact} adresine de yazabilirsin.</p>
<h2>Orvian’a sor yanlış bir yanıt verdi</h2><p>Yanıtlar yapay zekâ ile yazılır ve hatalı olabilir. Yanıtın altındaki “Yanıtı bildir”e dokun ya da bize yaz.</p>
<h2>Verilerimi nasıl indiririm?</h2><p>Ayarlar › Verilerim ve gizlilik › Verilerimi dışa aktar. Kişisel verilerinle ilgili haklarını <a href="/kvkk">KVKK Aydınlatma Metni</a>’nde bulabilirsin.</p>
<h2>Harita ya da rota hatalı</h2><p>Harita ve yer verisi OpenStreetMap katkıcılarından gelir ve hata içerebilir. Navigasyon yalnızca yardımcıdır; her zaman trafik kurallarına ve tabelalara uy. Hatalı yeri ya da rotayı bize yazarsan düzeltiriz.</p>`);

const supportEn = shell('en', '/support', 'Support', `<h1>Support</h1><p class="meta">Write to us with any question, suggestion or complaint about Orvian, in English or Turkish. We reply within 2 working days.</p>
<div class="summary"><b>Contact</b><a href="mailto:${legalContact}">${legalContact}</a></div>
<h2>Do I need an account?</h2><p>No. Discovery, the map, routes, navigation and trip plans work without an account. You need one for the Feed, friends, messages, written AI answers and cloud backup, and you must be at least ${accountMinAge} years old to open it.</p>
<h2>Where does Orvian work?</h2><p>The map, places, routes and navigation cover Türkiye. The app can be used in 12 languages; spoken directions are available in Turkish and English.</p>
<h2>How do I delete my account?</h2><p>In the app, open Profile › Settings › Account and profile › Delete account. Your account, community profile, posts, comments, messages and cloud backup are permanently deleted. If you cannot open the app, write to ${legalContact} from the e-mail address of your account.</p>
<h2>How do I report content or a user?</h2><p>Use “Report” and “Block” in the menu of the post, video, comment or profile. For a private message, press and hold the message. Reports are reviewed within 24 hours at the latest. In urgent cases you can also write to ${legalContact}.</p>
<h2>Ask Orvian gave me a wrong answer</h2><p>Answers are written by artificial intelligence and can be wrong. Tap “Report answer” below the answer or write to us.</p>
<h2>How do I download my data?</h2><p>Settings › My data and privacy › Export my data. Your rights over your personal data are explained in the <a href="/data-protection">Data Protection Notice</a>.</p>
<h2>The map or a route is wrong</h2><p>Map and place data comes from OpenStreetMap contributors and can contain errors. Navigation is only an aid; always follow traffic rules and road signs. Tell us about a wrong place or route and we will correct it.</p>`);

const pages = {
  '/gizlilik': documentPage('tr', '/gizlilik', 'privacy'),
  '/kosullar': documentPage('tr', '/kosullar', 'terms'),
  '/kvkk': documentPage('tr', '/kvkk', 'kvkk'),
  '/destek': support,
  '/privacy': documentPage('en', '/privacy', 'privacy'),
  '/terms': documentPage('en', '/terms', 'terms'),
  '/data-protection': documentPage('en', '/data-protection', 'kvkk'),
  '/support': supportEn,
};
const aliases = { '/aydinlatma': '/kvkk', '/gdpr': '/data-protection' };

const out = `// ÜRETİLMİŞ DOSYA — elle düzenleme. Kaynak: src/data/legal.ts, legalEn.ts · Üretici: scripts/build-legal-pages.mjs
export const legalPageAliases = ${JSON.stringify(aliases)};
export const legalPages = ${JSON.stringify(pages)};
`;
writeFileSync(new URL('../server/api/legalPages.js', import.meta.url), out);
console.log('legalPages.js:', Object.keys(pages).join(', '), Math.round(out.length / 1024) + ' KB');
