// Rebuild with @resvg/resvg-js on NODE_PATH. The app needs only the transparent PNGs.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { Resvg } = createRequire(import.meta.url)('@resvg/resvg-js');
const star = (x,y,r) => '<path transform="translate('+x+' '+y+') scale('+r/10+')" fill="#D08A28" stroke="none" d="M0-10 Q1-1 10 0 Q1 1 0 10 Q-1 1-10 0 Q-1-1 0-10Z"/>';
const icons = {
  itinerary: '<path d="M5 11l8-3 10 4 8-3v19l-8 3-10-4-8 3zM13 8v19m10-9v13"/><path stroke="#CA8119" d="M8 22c7 2 9-7 15-5" stroke-dasharray="2 4"/>'+star(25,9,9),
  concierge:'<path d="M31 16c1 8-4 13-13 13l-10 4 1-6a13 12 0 0 1 8-22"/>'+star(25,10,10)+'<path d="M11 18h1m5 0h1m5 0h1" stroke-width="3"/>',
  atlas:'<path d="M18 4a14 14 0 1 0 0 28M6 11h16M6 25h11M18 4C9 12 9 24 18 32M18 4q8 1 12 8"/><path stroke="#C58021" d="M26 17v14m-6-6 6 6 6-6"/>',
  quiet:'<path d="M5 14h5l9-8v24l-9-8H5z"/>'+star(27,14,8)+star(30,24,5),
  compare:'<path d="M6 8h12M6 18h20M6 28h24"/>'+star(27,8,7),
  look:'<path d="M4 19l14 8 14-8M4 25l14 8 14-8M4 13l14 8 14-8-14-9z"/>'+star(27,8,7),
  faq:'<path d="M30 17A13 13 0 0 1 5 24l1 7 6-2M5 24A13 13 0 0 1 20 5M14 15a4 4 0 1 1 6 3l-2 2v1m0 4v.3"/>'+star(28,8,7),
};
for (const [name,path] of Object.entries(icons)) {
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 36 36"><g stroke="#172A48" stroke-width="2.3" fill="none" stroke-linejoin="round" stroke-linecap="round">'+path+'</g></svg>';
  writeFileSync(new URL('../assets/plus/'+name+'.png',import.meta.url),new Resvg(svg).render().asPng());
}
