// Render selected AnimateIcons Lucide keyframes to small offline native strips.
import * as icons from '@animateicons/vanilla/lucide';
import { Resvg } from '@resvg/resvg-js';
import { PNG } from 'pngjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const out=path.resolve(root,'../../assets/animations/lucide');
fs.mkdirSync(out,{recursive:true});
for(const file of ['LICENSE','THIRD_PARTY_NOTICES.md'])
  fs.copyFileSync(path.join(root,'node_modules/@animateicons/vanilla',file),path.join(out,file));
function render(node,t){
  const {tag,attrs={},style={},animate={}}=node;
  const {transition={},...tracks}=animate;
  const x=parseFloat(style.originX??12), y=style.transformOrigin==='top center'?2:parseFloat(style.originY??12);
  let alpha=1;
  const transform=['translate('+x+' '+y+')'];
  for(const [key,values] of Object.entries(tracks)){
    const tr=transition[key]??transition;
    const p=Math.max(0,Math.min(1,(t-(tr.delay||0))/tr.duration));
    const times=tr.times||values.map((_,i)=>i/(values.length-1));
    const j=times.findIndex((v,i)=>i>0&&v>=p);
    const f=(1-Math.cos(Math.PI*(p-times[j-1])/(times[j]-times[j-1])))/2;
    const v=values[j-1]+f*(values[j]-values[j-1]);
    if(key==='opacity'){alpha=v;continue;}
    const cmd={scaleX:'scale('+v+' 1)',rotate:'rotate('+v+')',skewX:'skewX('+v+')',x:'translate('+v+' 0)',y:'translate(0 '+v+')',scale:'scale('+v+')',scaleY:'scale(1 '+v+')'}[key];
    if(!cmd||!Number.isFinite(v))throw Error(key);
    transform.push(cmd);
  }
  transform.push('translate('+(-x)+' '+(-y)+')');
  const body=(node.children||[]).map(child=>render(child,t)).join('');
  if(tag==='svg')return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 28 28" width="72" height="72" stroke="black" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><g transform="'+transform.join(' ')+'">'+body+'</g></svg>';
  return '<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+' opacity="'+alpha+'" transform="'+transform.join(' ')+'">'+body+'</'+tag+'>';
}
const specs={Bell:1.1,Search:1,Navigation:.75,Map:.8,Compass:1,ExternalLink:.6,Languages:.75,User:.6,Info:.68,History:.9,LockKeyhole:.55,
  Volume2:0.8,MapPin:0.7,Globe:0.9,Cloud:0.7,MessageCircle:0.65,Route:0.75,TriangleAlert:0.6,Settings:0.9,ArrowRight:0.6,Sparkles:1.05,Camera:0.7,Calendar:0.6,Plus:0.5,Minus:0.5,Share:0.6,Mail:0.8,X:0.5,SlidersHorizontal:0.75};
for(const [name,duration] of Object.entries(specs)){
  const img=new PNG({width:72*24,height:72});
  for(let frame=0;frame<24;frame++){
    const svg=render(icons[name],duration*frame/23);
    const data=new Resvg(svg).render().pixels;
    for(let y=0;y<72;y++)data.copy(img.data,(y*img.width+72*frame)*4,y*288,(y+1)*288);
  }
  fs.writeFileSync(path.join(out,name+'.png'),PNG.sync.write(img));
}
