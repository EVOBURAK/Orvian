// Grup kapakları: konu başına bir düz çizim (640×360), assets/groups/<konu>.webp. Çizimler burada, dış kaynak yok.
// Kullanım: node scripts/build-group-covers.mjs   (bilgisayardaki Chrome çizer, Python/Pillow WebP yapar; CHROME_PATH verilebilir)
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const W = 640, H = 360;
const sky = (a, b, c = b) => `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".62" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`;
const p = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const c = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const line = (d, color, width, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const cloud = (x, y, k = 1, o = .85) => `<g transform="translate(${x} ${y}) scale(${k})" fill="#fff" opacity="${o}"><circle cx="0" cy="0" r="17"/><circle cx="24" cy="-9" r="23"/><circle cx="52" cy="0" r="17"/><rect x="-4" y="-2" width="60" height="19" rx="9"/></g>`;
const pine = (x, y, k = 1, dark = '#17594A') => `<g transform="translate(${x} ${y}) scale(${k})"><rect x="-4" y="-8" width="8" height="16" fill="#6B4A32"/>${p('M0-86 24-46H13L30-20H-30L-13-46H-24Z', dark)}${p('M0-86 24-46H13L30-20H0Z', '#000', 'opacity=".1"')}</g>`;
const wheel = (x, y, r, w = 6, tire = '#1D2433') => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${tire}" stroke-width="${w}"/>`;
const person = (x, y, k, shirt, pants = '#26324A', skin = '#E7B08A') => `<g transform="translate(${x} ${y}) scale(${k})">${line('M-5 0-8 30M5 0 9 30', pants, 9)}<rect x="-12" y="-38" width="24" height="42" rx="11" fill="${shirt}"/>${c(0, -52, 11, skin)}${p('M-12-54a12 12 0 0 1 24 0Z', '#3A2A22')}</g>`;

const scenes = {
  dag: () => sky('#2C6FD1', '#8CC4F2', '#DDEFFB') + c(520, 78, 34, '#FFE3A1') + cloud(90, 82, .9) + cloud(410, 118, .7, .7)
    + p('M-20 360 130 176 214 254 300 150 420 292 520 200 680 360Z', '#7FA6CF') + p('M80 360 318 62 560 360Z', '#3F5F8C')
    + p('M318 62 246 152 284 142 304 168 330 140 352 166 392 154Z', '#fff') + p('M318 62 392 154 560 360H338Z', '#22395E', 'opacity=".38"')
    + p('M-10 360 90 268 190 330 260 300 330 360Z', '#2C4B45') + p('M300 360 430 290 540 340 660 276V360Z', '#24403C')
    + line('M318 62V28', '#5A3B28', 4) + p('M320 28 354 38 320 48Z', '#E8443A')
    + `<g transform="translate(243 163) rotate(-8)">${person(0, 0, .62, '#F0803C')}<rect x="-15" y="-24" width="9" height="19" rx="4" fill="#C7452A"/>${line('M9-14 22 18', '#EFD9B4', 2.6)}</g>`,
  yuruyus: () => sky('#8FD0E8', '#D9F0E4', '#F3F6DC') + c(110, 80, 30, '#FFE9A8') + cloud(430, 74, 1)
    + p('M0 230C120 160 210 190 320 176S540 130 640 190V360H0Z', '#9CCBA0') + p('M0 268C150 214 250 250 380 226S560 218 640 240V360H0Z', '#5FA777')
    + p('M0 306C130 270 260 296 360 278S560 262 640 288V360H0Z', '#37805C')
    + p('M392 226C350 248 430 262 396 284S262 312 300 360H438C400 318 468 300 474 280S402 246 404 226Z', '#F1DDB0')
    + pine(80, 296, 1.1) + pine(132, 306, .85, '#1E6A56') + pine(560, 288, 1.15) + pine(508, 292, .8, '#1E6A56')
    + `<g transform="translate(352 312)">${person(0, 0, .95, '#E9573F')}<rect x="-22" y="-37" width="13" height="29" rx="6" fill="#2D5BA8"/>${line('M12-18 24 28', '#8A5A35', 3.4)}</g>`
    + `<g transform="translate(410 306)">${person(0, 0, .85, '#F4B23C', '#36475F')}</g>`
    + `<g transform="translate(212 300)"><rect x="-4" y="-46" width="8" height="58" rx="2" fill="#7A5236"/><path d="M-28-44H24l12 10-12 10H-28Z" fill="#FFF6E2"/><rect x="-18" y="-40" width="20" height="5" fill="#fff"/><rect x="-18" y="-34" width="20" height="5" fill="#D83A33"/></g>`,
  kamp: () => sky('#141C4A', '#3B3F86', '#8B5C93') + [...Array(34)].map((_, i) => c((i * 97) % W, (i * 53) % 168, i % 5 ? 1.4 : 2.4, '#fff', `opacity="${.45 + (i % 4) * .15}"`)).join('') + c(505, 74, 27, '#FFF1C9') + c(494, 67, 24, '#232A63')
    + p('M0 260 120 170 214 236 330 158 470 248 560 200 640 250V360H0Z', '#2B2F66') + p('M0 292C170 262 460 262 640 292V360H0Z', '#1C2A3C')
    + pine(52, 298, 1.5, '#122B33') + pine(112, 304, 1.1, '#16343A') + pine(596, 300, 1.55, '#122B33') + pine(542, 306, 1.05, '#16343A')
    + p('M172 322 268 182 372 322Z', '#F58B3A') + p('M268 182 372 322H300Z', '#C9602A') + p('M268 182 238 322H300Z', '#5B2A24') + p('M268 200 250 322H288Z', '#FFD680')
    + line('M268 182 142 326M268 182 400 326', '#F7D9B8', 1.8)
    + `<ellipse cx="442" cy="322" rx="76" ry="15" fill="#FFB347" opacity=".24"/>` + line('M418 328 466 314M418 314 466 328', '#6E4530', 9)
    + p('M442 254C470 282 466 318 442 320C418 318 416 286 432 276C432 288 440 288 440 280C440 270 436 264 442 254Z', '#FF8A2B') + p('M442 286C455 299 452 318 442 319C432 318 430 302 442 286Z', '#FFE08A'),
  bisiklet: () => sky('#FFD9A0', '#FFEFD2', '#FFF8EA') + c(330, 156, 64, '#FF9F4A') + p('M0 236C130 186 260 226 390 196S560 180 640 206V360H0Z', '#F0B36A') + p('M0 270C180 240 420 262 640 238V360H0Z', '#C97C4B')
    + p('M0 306H640V360H0Z', '#4B4458') + `<g stroke="#F9E4B8" stroke-width="5" stroke-dasharray="44 32"><path d="M8 336H640"/></g>`
    + `<g transform="translate(320 262)">${wheel(-74, 14, 41)}${wheel(74, 14, 41)}${c(-74, 14, 5, '#1D2433')}${c(74, 14, 5, '#1D2433')}`
    + line('M-74 14-34-42H46L74 14M-34-42-6 16H-74M46-42-6 16', '#E3453A', 8) + line('M46-42 38-66H62M-34-42-40-58', '#1D2433', 7) + line('M-56-60H-26', '#1D2433', 9) + c(-6, 16, 11, '#1D2433')
    + line('M-36-66-4-112 34-84 54-68', '#2C68C4', 20) + line('M-38-66 0-38-8 10', '#26324A', 15) + line('M-38-66-12-20 6 32', '#36475F', 15) + c(10, -132, 16, '#E7B08A') + p('M-9-134C-9-160 30-162 32-134Z', '#F4C542') + '</g>',
  motosiklet: () => sky('#F0644A', '#F9A65F', '#FFDFA3') + c(470, 154, 46, '#FFF0C2') + p('M0 246 110 162 230 236 330 178 450 240 560 188 640 230V360H0Z', '#A4455A') + p('M0 282C200 240 440 268 640 256V360H0Z', '#5B2E55')
    + p('M0 308H640V360H0Z', '#2B2438') + `<g stroke="#FFD98C" stroke-width="5" stroke-dasharray="46 34"><path d="M4 338H640"/></g>`
    + `<g transform="translate(312 274)">${wheel(-86, 6, 37, 14, '#15131F')}${wheel(90, 6, 37, 14, '#15131F')}${c(-86, 6, 12, '#B9C0CC')}${c(90, 6, 12, '#B9C0CC')}`
    + line('M90 6 56-62 38-74', '#8C94A5', 9) + p('M-116-44C-84-62-54-54-30-40L34-46 60-40 46-8 12 20H-40L-60-14-98-22Z', '#1F3C74') + p('M-34-44C-14-72 32-70 52-44L30-22H-20Z', '#2E6BDD') + p('M-112-46C-86-62-50-58-30-42L-46-30H-94Z', '#15131F')
    + `<rect x="-32" y="-18" width="52" height="36" rx="9" fill="#8C94A5"/>` + line('M-40 18-108 22', '#C9CFDA', 9) + c(66, -50, 10, '#FFF3C4')
    + line('M-50-56-22-108 20-84 42-72', '#2A2E3E', 23) + line('M-50-52 4-36-10 14', '#3B4157', 18) + c(-8, -132, 22, '#F2F4F8') + p('M-4-142H16C18-130 14-124 6-122H-6Z', '#20283C') + '</g>',
  karavan: () => sky('#58B9D6', '#B9E3DF', '#F7EFCF') + c(108, 86, 32, '#FFEFB5') + cloud(470, 70, .95) + p('M0 238C140 186 300 226 420 200S580 196 640 212V360H0Z', '#7DB89C') + p('M0 284C200 262 420 280 640 262V360H0Z', '#4E9276')
    + p('M0 312H640V360H0Z', '#56505F') + `<g stroke="#FBE8BC" stroke-width="5" stroke-dasharray="46 34"><path d="M4 340H640"/></g>`
    + `<g transform="translate(300 246)"><path d="M-134-88H96C122-88 128-66 140-34L156-26V54H-134Q-146 54-146 42V-76Q-146-88-134-88Z" fill="#FFFDF7"/><path d="M-146-6H156V54H-134Q-146 54-146 42Z" fill="#F07B3F"/><path d="M-146-6H156V4H-146Z" fill="#F9C74F"/>`
    + `<rect x="-122" y="-68" width="62" height="42" rx="8" fill="#3B6E86"/><rect x="-46" y="-68" width="62" height="42" rx="8" fill="#3B6E86"/><path d="M78-68H104C114-62 118-46 124-28H78Z" fill="#3B6E86"/><rect x="28" y="-70" width="40" height="112" rx="7" fill="#F3E3C6"/><rect x="35" y="-62" width="26" height="36" rx="5" fill="#3B6E86"/>`
    + `<rect x="-96" y="-104" width="74" height="16" rx="7" fill="#DDD3C2"/><path d="M-130-74H20l12 20H-142Z" fill="#E8443A"/><path d="M-100-74H-70l-6 20H-108ZM-40-74H-10l2 20H-40Z" fill="#fff"/>`
    + `${c(-84, 54, 27, '#262331')}${c(-84, 54, 11, '#D9DCE4')}${c(96, 54, 27, '#262331')}${c(96, 54, 11, '#D9DCE4')}<rect x="146" y="8" width="12" height="14" rx="4" fill="#FFF3C4"/></g>` + pine(560, 300, 1.35) + pine(608, 306, 1),
  foto: () => sky('#5B3F8F', '#D9708A', '#FFC98A') + c(170, 170, 40, '#FFE7B8') + p('M0 246 96 182 190 236 300 160 420 236 520 176 640 240V360H0Z', '#8A4A7F') + p('M0 292C200 258 420 276 640 262V360H0Z', '#4A2C5E')
    + `<g transform="translate(372 196)">${line('M0 58-54 150M0 58 54 150M0 58V146', '#231A35', 11)}<rect x="-98" y="-46" width="196" height="116" rx="22" fill="#241C38"/><path d="M-44-46-30-74H34L46-46Z" fill="#33284E"/><rect x="-98" y="-14" width="196" height="50" fill="#3E3260"/><rect x="62" y="-36" width="22" height="13" rx="5" fill="#FFCE7A"/>${c(0, 14, 49, '#171026')}${c(0, 14, 38, '#5D7FD0')}${c(0, 14, 26, '#28407F')}${c(-12, 1, 9, '#fff', 'opacity=".8"')}<rect x="-84" y="-62" width="30" height="16" rx="6" fill="#E8443A"/></g>`,
  tarih: () => sky('#F2B66D', '#FAD9A2', '#FFF1D3') + c(500, 98, 40, '#FFF6DA') + p('M0 262C170 214 330 250 470 226S600 228 640 234V360H0Z', '#D3A268') + p('M0 302C200 280 440 296 640 280V360H0Z', '#B07E4A')
    + `<g transform="translate(300 300)"><rect x="-176" y="-8" width="352" height="16" fill="#E9DCC4"/><rect x="-160" y="-22" width="320" height="15" fill="#F6ECD9"/>`
    + [-132, -80, -28, 24, 76, 128].map((x, i) => `<rect x="${x - 15}" y="${i === 5 ? -96 : -156}" width="30" height="${i === 5 ? 74 : 134}" fill="#FBF4E6"/><rect x="${x + 4}" y="${i === 5 ? -96 : -156}" width="11" height="${i === 5 ? 74 : 134}" fill="#DCCBAA"/>${line(`M${x - 6}${i === 5 ? -90 : -150}V-26`, '#E5D6B9', 2.6)}<rect x="${x - 20}" y="-32" width="40" height="10" rx="3" fill="#EFE2CA"/>${i === 5 ? '' : `<rect x="${x - 21}" y="-168" width="42" height="13" rx="3" fill="#EFE2CA"/>`}`).join('')
    + `<rect x="-158" y="-190" width="262" height="22" fill="#F6ECD9"/><path d="M-166-190H112L-27-240Z" fill="#FBF4E6"/><path d="M-27-240 112-190H40Z" fill="#DCCBAA"/><path d="M-112-196H58L-27-226Z" fill="#E3D2B0"/><rect x="146" y="-24" width="54" height="30" rx="4" transform="rotate(9 170 -10)" fill="#EADBBE"/></g>` + pine(596, 316, .95, '#5E7A45') + pine(38, 322, .8, '#5E7A45'),
  lezzet: () => `<rect width="640" height="360" fill="#F6E3C8"/>${[...Array(9)].map((_, i) => `<rect x="${i * 80}" width="40" height="360" fill="#EFCFA4" opacity=".55"/>`).join('')}${[...Array(5)].map((_, i) => `<rect y="${i * 80 + 10}" width="640" height="40" fill="#E8B98A" opacity=".35"/>`).join('')}`
    + c(320, 186, 134, '#C9A06F', 'opacity=".5"') + c(320, 180, 132, '#fff') + c(320, 180, 104, '#EEF3F6')
    + p('M246 176C262 122 370 116 396 172 404 220 356 254 312 250 268 248 236 220 246 176Z', '#B9572F') + p('M262 176C278 138 356 134 378 174 384 206 346 232 312 230 280 230 254 206 262 176Z', '#D9793F')
    + [[284, 170], [312, 158], [342, 166], [300, 196], [332, 200], [358, 188]].map(([x, y]) => c(x, y, 12, '#8E3B20') + c(x - 3, y - 4, 4, '#C2653E')).join('') + p('M352 238C378 230 398 212 404 190 416 212 402 246 372 254Z', '#5C9A4C') + c(262, 232, 15, '#E23B30') + c(290, 252, 14, '#E23B30') + p('M284 158Q312 138 346 154', 'none', 'stroke="#FFF7E8" stroke-width="8" stroke-linecap="round"')
    + `<g fill="none" stroke="#8792A5" stroke-width="10" stroke-linecap="round"><path d="M134 96V268"/><path d="M116 92V136Q134 160 152 136V92M134 92V130" stroke-width="7"/><path d="M506 176V268"/></g><path d="M506 88C536 92 536 180 506 184Z" fill="#8792A5"/>` + `<g transform="translate(560 86)">${c(0, 0, 38, '#fff')}${p('M-19-16H19L12 22H-12Z', '#D96A33', 'opacity=".9"')}</g>`,
  deniz: () => sky('#48B7E8', '#A9E3F2', '#DDF6F4') + c(530, 74, 34, '#FFF0B3') + cloud(100, 76, 1) + p('M430 186C480 128 560 122 640 142V230H430Z', '#6FA37F') + p('M0 196H640V360H0Z', '#1C8FC2') + p('M0 236C80 226 130 246 210 236S370 226 450 238 580 246 640 234V360H0Z', '#1577AE') + p('M0 286C90 274 160 296 250 284S430 276 520 290 610 292 640 284V360H0Z', '#0F5F97')
    + `<g transform="translate(250 214)"><path d="M-104 0H112C104 36 80 48 52 48H-56C-84 48-98 28-104 0Z" fill="#fff"/><path d="M-102 14H110L104 27H-94Z" fill="#E8443A"/><rect x="-3" y="-150" width="6" height="150" fill="#8A6242"/><path d="M8-146C62-108 78-58 78-14H8Z" fill="#FFF6E0"/><path d="M-9-122C-48-86-66-48-68-14H-9Z" fill="#FFB44C"/></g>`
    + `<g transform="translate(494 304)">${c(0, 0, 25, '#F4B23C')}<rect x="-27" y="-12" width="54" height="23" rx="11" fill="#16344F"/><rect x="-21" y="-7" width="42" height="13" rx="6" fill="#8FE0F5"/>${line('M27-6C44-8 42-34 40-50', '#E8443A', 8)}</g>` + p('M0 322C90 306 170 332 260 318S430 312 520 326 610 328 640 318V360H0Z', '#0B4C7E'),
  kis: () => sky('#6FA8E6', '#C3DEF7', '#F2F8FE') + [...Array(30)].map((_, i) => c((i * 131) % W, (i * 67) % 250, 2 + (i % 3), '#fff', 'opacity=".85"')).join('') + p('M-20 300 120 130 230 236 330 116 470 250 560 160 680 300V360H-20Z', '#9DBFE4') + p('M120 130 84 174 108 168 124 184 142 166 164 174ZM330 116 288 168 314 160 332 178 354 158 384 170Z', '#fff')
    + p('M0 246C220 214 420 320 640 326V360H0Z', '#fff') + p('M0 296C200 270 420 340 640 344V360H0Z', '#DCEBF9') + pine(70, 268, 1.15, '#2A6A6E') + pine(122, 274, .85, '#357D7D') + pine(566, 330, 1.2, '#2A6A6E')
    + `<g transform="translate(328 270) rotate(14)">${line('M-62 34H70Q82 34 86 24', '#E8443A', 7)}${line('M-10-30-22 4 0 30M6-30 26 0 16 32', '#26324A', 14)}${line('M-6-38 18-74', '#F07B3F', 25)}${line('M16-66 44-44 58 26M10-60-20-34-34 32', '#1D2433', 4)}${line('M16-66 42-46M12-62-14-38', '#F07B3F', 11)}${c(30, -92, 15, '#E7B08A')}${p('M14-92C14-116 48-114 47-92Z', '#2C68C4')}<rect x="28" y="-97" width="20" height="9" rx="4" fill="#FFD25E"/></g>`,
  aile: () => sky('#8AD0F0', '#D6F1E6', '#FBF6D9') + c(96, 80, 32, '#FFE59A') + cloud(330, 66, .95) + p('M0 236C160 184 320 232 460 204S600 206 640 214V360H0Z', '#A5D49B') + p('M0 280C200 250 430 280 640 258V360H0Z', '#6DB577')
    + `<g transform="translate(494 112)">${p('M0-46C42-46 58-8 44 20 34 40 14 50 0 58-14 50-34 40-44 20-58-8-42-46 0-46Z', '#E8443A')}${p('M0-46C16-36 22 30 0 58-22 30-16-36 0-46Z', '#FFD25E')}${line('M-9 57V72M9 57V72', '#6B4A32', 2.4)}<rect x="-12" y="72" width="24" height="16" rx="4" fill="#9A6B45"/></g>`
    + `<g transform="translate(260 300)">${person(0, 0, 1.15, '#2C68C4')}${person(78, 0, 1.08, '#E9573F', '#5B3F8F')}${person(41, 10, .74, '#F4B23C', '#2F7D5D')}${person(-46, 12, .68, '#8B5CC9', '#36475F')}${line('M12-30 34-16M66-28 49-16M-12-30-38-14', '#E7B08A', 6)}</g>` + pine(560, 306, 1.2, '#2E7D5B') + pine(604, 312, .9, '#3B8F6A') + pine(60, 310, 1.05, '#2E7D5B'),
  diger: () => sky('#2F62D9', '#5FA0F5', '#BFE0FF') + cloud(80, 90, 1.1) + cloud(470, 118, .9) + `<g transform="translate(320 196)">${c(0, 0, 104, '#fff')}${c(0, 0, 90, '#EEF5FF')}${line('M0-82V-68M0 82V68M-82 0H-68M82 0H68', '#8AA3C6', 6)}${p('M46-52 16 14-16-14Z', '#E8443A')}${p('M-46 52-16-14 16 14Z', '#26324A')}${c(0, 0, 9, '#fff')}</g>` + p('M0 318C200 286 430 326 640 300V360H0Z', '#1E4AA8'),
};
const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((file) => file && existsSync(file));
if (!chrome) throw new Error('Chrome bulunamadı (CHROME_PATH ile yolunu ver).');
const out = path.resolve(import.meta.dirname, '../assets/groups');
mkdirSync(out, { recursive: true });
const work = mkdtempSync(path.join(tmpdir(), 'orvian-grup-'));
const list = Object.entries(scenes);
async function draw([id, scene], slot) {
  const page = path.join(work, id + '.html'), file = path.join(out, id + '.png');
  writeFileSync(page, `<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="display:block">${scene()}</svg></body>`);
  await new Promise((done) => spawn(chrome, ['--headless=new', '--no-first-run', '--hide-scrollbars', `--window-size=${W},${H}`, '--user-data-dir=' + path.join(work, 'profil' + slot), '--screenshot=' + file, pathToFileURL(page).href], { stdio: 'ignore' }).on('exit', done));
  if (!existsSync(file)) throw new Error(id + ' çizilemedi');
}
try { for (let at = 0; at < list.length; at += 4) await Promise.all(list.slice(at, at + 4).map(draw)); }
finally { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
const { status } = spawnSync('python', ['-c', `import os,sys\nfrom PIL import Image\nd=sys.argv[1]\nfor f in [f for f in os.listdir(d) if f.endswith('.png')]:\n    Image.open(os.path.join(d,f)).convert('RGB').save(os.path.join(d,f[:-4]+'.webp'),quality=88,method=6); os.remove(os.path.join(d,f))`, out], { stdio: 'inherit' });
if (status) throw new Error('WebP yapılamadı');
console.log(list.length + ' kapak: ' + out);
