// From scripts/orvian-motion: npm ci --legacy-peer-deps && npm run render
// Render Libraries.dev's geometric presets offline. No browser, canvas, or
// JS animation loop needed at runtime. Each row is a separate alpha mask.
const { resolvePreset, MODE_FRAMES } = require('thinking-orbs/engine');
const { PNG } = require('pngjs');
const fs = require('node:fs');
const path = require('node:path');
const out = path.resolve(__dirname, '../../assets/experience');
const frames = 32, size = 64;
for(const state of ['searching','working','listening']){
  const {mode, speed, opts} = resolvePreset(state,20);
  const img = new PNG({width:frames*size, height:size});
  for(let i=0;i<frames;i++){
    const {dots}=MODE_FRAMES[mode](20, i*speed/22, opts);
    for(const dot of dots){
      const x=dot.x*size/20, y=dot.y*size/20, r=dot.r*size/20;
      for(let v=Math.max(0,Math.floor(y-r-1));v<Math.min(size,y+r+1);v++){
        for(let u=Math.max(0,Math.floor(x-r-1));u<Math.min(size,x+r+1);u++){
          const area=Math.min(1, Math.max(0, r+.5-Math.hypot(u+.5-x,v+.5-y)));
          const a=area*Math.min(1,(dot.a??1)*1.62)*Math.min(1,.42+.72*dot.white);
          const offset=4*(v*img.width+i*size+u);
          img.data[offset]=img.data[offset+1]=img.data[offset+2]=255;
          img.data[offset+3]=Math.round((1-a)*img.data[offset+3]+a*255);
        }
      }
    }
  }
  fs.writeFileSync(path.join(out,'orb-'+state+'.png'),PNG.sync.write(img));
}
fs.copyFileSync(path.join(path.dirname(require.resolve('thinking-orbs/package.json')),'LICENSE'),path.join(out,'thinking-orbs-LICENSE.txt'));
