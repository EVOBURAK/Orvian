// Source artwork for Orvian's route controls. Use alpha masks to follow the day/night palette.
import {Resvg} from '@resvg/resvg-js';
import {writeFileSync} from 'node:fs';
const symbols={
  'flight':`<path d="M2.8 12.4 6 13.6 14 13.6 9.8 3.5Q9.4 2.2 11 2.2H12.6Q13.5 2.2 14 2.9L22.3 13.5H26.8C32.1 13.5 32.1 18.5 26.8 18.5H22.3L14 29.1Q13.5 29.8 12.6 29.8H11Q9.4 29.8 9.8 28.5L14 18.4H6L2.8 19.6Q1 20.3 1.6 18.3L2.4 16 1.6 13.7Q1 11.7 2.8 12.4Z"/>`,
  'finish':`<path d="M5 29V4.7C12-.5 19.2 10.1 27 4.3V20.1C19.2 26.1 12 15 5 20.6" fill="none" stroke="black" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M5 4.7Q8 2.6 12.3 4.3V9.5Q8 7.8 5 9.9ZM5 15.3Q8 13.2 12.3 14.8V20Q8 18.5 5 20.6ZM12.3 9.5L19.6 11.8V17.1L12.3 14.8ZM19.6 6.5Q23 7.7 27 4.3V9.6Q23 12.9 19.6 11.8ZM19.6 17.1Q23 18.1 27 14.9V20.1Q23 23.3 19.6 22.3Z"/>`,
  'end-route':`<path fill-rule="evenodd" d="M16 1.5a14.5 14.5 0 1 1 0 29 14.5 14.5 0 1 1 0-29M12 9.7h8a2.3 2.3 0 0 1 2.3 2.3v8a2.3 2.3 0 0 1-2.3 2.3h-8A2.3 2.3 0 0 1 9.7 20v-8A2.3 2.3 0 0 1 12 9.7Z"/>`
};
for(const [name,body] of Object.entries(symbols)){
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 32 32">'+body+'</svg>';
  writeFileSync(new URL('../../assets/animations/'+name+'.png',import.meta.url),new Resvg(svg).render().asPng());
}
