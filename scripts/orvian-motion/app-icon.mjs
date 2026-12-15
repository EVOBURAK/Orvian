// Package the supplied, opaque iOS master for all Android densities and web.
// Run with node scripts/orvian-motion/app-icon.mjs (needs ffmpeg).
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { PNG } from 'pngjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const brand = root+'assets/brand/';
const resource = root+'android/app/src/main/res/';
const source = brand+'orvian-icon.png';
const png = PNG.sync.read(readFileSync(source));
if (png.width !== 1024 || png.height !== 1024 || png.alpha) throw Error('Expected an opaque 1024px master');

// A separate one-colour binoculars glyph. Android tints the silhouette at runtime.
// The bridge, gate and mountain are negative space to stay readable at 24dp.
function glyph(file, px, size) {
  const offset = (px-size)/2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${px} ${px}">
    <g transform="translate(${offset} ${offset}) scale(${size/100})" fill="white">
      <path fill-rule="evenodd" d="M4 43 17 24Q19 20 24 20H32Q37 20 39 26Q50 24 61 26Q63 20 68 20H76Q81 20 83 24L96 43A26 26 0 1 1 50 67 26 26 0 1 1 4 43ZM42 33Q50 31 58 33L50 43Z
        M6 54a20 20 0 1 0 40 0a20 20 0 1 0-40 0M54 54a20 20 0 1 0 40 0a20 20 0 1 0-40 0"/>
      <clipPath id="lens"><circle cx="26" cy="54" r="21"/><circle cx="74" cy="54" r="21"/></clipPath>
      <g clip-path="url(#lens)">
        <path d="M11 76V54H9V49H15V46H20V43H32V46H37V49H43V54H41V76H33V60a7 7 0 0 0-14 0V76Z"/>
        <circle cx="82" cy="45" r="4.3"/>
        <path d="M51 63Q58 62 69 54Q73 51 77 54Q87 61 97 63V78H51Z"/>
      </g>
    </g></svg>`;
  writeFileSync(file, new Resvg(svg).render().asPng());
}

function packageSize(file, size, box=size, input=source) {
  const webp=file.endsWith('.webp');
  const filters=['format=rgba','scale='+size+':'+size+':flags=lanczos'];
  if (box!==size) filters.push('pad='+box+':'+box+':(ow-iw)/2:(oh-ih)/2:color=0x03144A');
  execFileSync('ffmpeg', ['-loglevel','error','-y','-i',input,'-vf',filters.join(','),'-frames:v','1',
    ...(webp?['-c:v','libwebp','-lossless','1']:[]),file], {windowsHide:true});
}

const mono=brand+'orvian-monochrome.png';
glyph(mono, 1024, 584);
glyph(brand+'orvian-notification.png',96,92);
packageSize(brand+'orvian-foreground.png',716,1024);
packageSize(brand+'orvian-favicon.png',64);
for (const [bucket, scale] of Object.entries({mdpi:1,hdpi:1.5,xhdpi:2,xxhdpi:3,xxxhdpi:4})) {
  const mip=resource+'mipmap-'+bucket+'/ic_launcher';
  const draw=resource+'drawable-'+bucket+'/';
  const box=108*scale;
  packageSize(mip+'.webp',48*scale);
  packageSize(mip+'_round.webp',48*scale);
  packageSize(mip+'_foreground.webp',box,box,brand+'orvian-foreground.png');
  packageSize(mip+'_monochrome.webp',box,box,mono);
  glyph(draw+'notification_icon.png',24*scale,23*scale);
  packageSize(draw+'splashscreen_logo.png',144*scale,288*scale);
}
