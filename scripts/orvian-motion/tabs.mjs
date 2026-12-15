// Five small optical animations for the travel bar. Output is a 36-frame, tintable alpha strip.
import {Resvg} from '@resvg/resvg-js';
import {PNG} from 'pngjs';
import {writeFileSync} from 'node:fs';

const n=36, side=104;
const pulse=(t,center,span)=>Math.cos(Math.min(1,Math.abs(t-center)/span)*Math.PI/2)**2;
const group=(transform,children)=>`<g transform="${transform}">${children}</g>`;
const path=(d,solid=false)=>`<path d="${d}" ${solid?'fill="black" stroke="none" fill-rule="evenodd"':''}/>`;
const around=(op,children)=>group('translate(16 16) '+op+' translate(-16 -16)',children);
const motions={
  home(t) {
    const rise=pulse(t,.34,.30), land=pulse(t,.65,.22);
    const roof=path('M4.7 15L14.5 5.8Q16 4.4 17.5 5.8L27.3 15');
    const base=path('M6.8 15.55L16 7.1L25.2 15.55V24Q25.2 27 22.4 27H19V19.8Q19 18.5 17.8 18.5H14.2Q13 18.5 13 19.8V27H9.6Q6.8 27 6.8 24Z',true);
    return group('translate(0 '+(-2.1*rise+land)+')',roof)+around('scale('+(1+.09*land)+' '+(1+.12*rise-.1*land)+')',base);
  },
  map(t) {
    const fold=pulse(t,.29,.28)-.16*pulse(t,.62,.24);
    const width=7-3.5*fold, peak=4+2.4*fold;
    return [-1,0,1].map(i=>{
      const x=16+i*(width+1.26)-width/2;
      const y=5.2-.95*fold+(i===0?0:peak);
      const slant=i===0?peak:-peak;
      return path(`M${x} ${y}l${width} ${slant}v17.4l${-width} ${-slant}Z`,true);
    }).join('');
  },
  feed(t) {
    const slide=pulse(t,.36,.32);
    return [-1,0,1].map((i,k)=>{
      const y=16+5.4*i-2.2*pulse(t,.23+.16*k,.22);
      return group(`translate(${(1-Math.abs(i))*3*slide} ${y})`,
        i===-1?path('M4.4 0L16 -5.8L27.6 0L16 5.8Z',true):path('M5.4 0L16 5.3L26.6 0'));
    }).join('');
  },
  trips(t) {
    const tilt=pulse(t,.28,.26)-.65*pulse(t,.60,.25);
    const grip=path('M11.5 9V7Q11.5 5 13.4 5H18.6Q20.5 5 20.5 7V9');
    const body=path('M4.5 12Q4.5 8.8 7.7 8.8H24.3Q27.5 8.8 27.5 12V15.6H18V14.8H14V15.6H4.5ZM4.5 17.3H14V19H18V17.3H27.5V23Q27.5 26.6 24 26.6H8Q4.5 26.6 4.5 23Z',true);
    return around('rotate('+14*tilt+')',group('translate(0 '+(-2*pulse(t,.5,.4))+')',body+group('translate(0 '+2*tilt+')',grip)));
  },
  profile(t) {
    const nod=pulse(t,.24,.22), hop=pulse(t,.52,.26);
    const face=`<circle cx="${16+2*hop}" cy="${10.1+1.8*nod-1.7*hop}" r="5.95" stroke="none" fill="black"/>`;
    return face+group('translate(0 '+(nod-.8*hop)+')',path('M5.4 24.5C6 15.2 26 15.2 26.6 24.5Q26.8 27 24.4 27H7.6Q5.2 27 5.4 24.5Z',true));
  },
};
for(const [key,draw] of Object.entries(motions)){
  const img=new PNG({width:n*side,height:side});
  for(let j=0;j<n;j++){
    const source=`<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 32 32" stroke="black" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none">${draw(j/(n-1))}</svg>`;
    const frame=new Resvg(source).render().pixels;
    for(let y=0;y<side;y++)frame.copy(img.data,4*(y*img.width+side*j),side*y*4,side*(y+1)*4);
  }
  writeFileSync(new URL('../../assets/animations/tab-'+key+'.png',import.meta.url),PNG.sync.write(img));
}
