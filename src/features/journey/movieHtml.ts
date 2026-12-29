type Stop = { name: string; latitude: number; longitude: number; visited: boolean };
/** Film sayfasındaki yazılar; Movie.tsx seçili dilde verir ("{n}" yüzde ilerlemedir). */
export type MovieLabels = { summary: string; memories: string; preparing: string; create: string; creating: string; again: string; retry: string };
export function movieHtml(photos: string[], title: string, stops: Stop[], labels: MovieLabels = {
  summary: stops.length + ' durak · ' + stops.filter((stop) => stop.visited).length + ' ziyaret', memories: 'Anılarımdan', preparing: 'Hazırlanıyor…',
  create: 'Müzikli filmi oluştur', creating: 'Oluşturuluyor · %{n}', again: 'Tekrar oluştur', retry: 'Yeniden dene',
}) {
  if (!photos.length) return '';
  const input = JSON.stringify({ photos, title, stops, labels }).replace(/</g, '\\u003c');
  return (
    '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><style>body{margin:0;font-family:system-ui;background:#19142c;text-align:center}canvas{display:block;height:366px;margin:auto;max-width:100%;object-fit:contain}button{background:#eee9fb;color:#412477;border:0;padding:14px 22px;margin:8px;border-radius:22px;font-weight:bold;font-size:16px}</style><canvas width="540" height="960"></canvas><button disabled>Hazırlanıyor…</button><script>const data=' +
    input +
    ';' +
    engine +
    '</script>'
  );
}
const engine = String.raw`
const canvas=document.querySelector('canvas'),btn=document.querySelector('button'),ctx=canvas.getContext('2d');
const {photos,title,stops,labels}=data;
btn.textContent=labels.preparing;
const images=photos.map(s=>{const img=new Image();img.src='data:image/jpeg;base64,'+s;return img});
const xs=stops.map(p=>p.longitude),ys=stops.map(p=>p.latitude);
const scale=Math.min(380/Math.max(.0001,Math.max(...xs)-Math.min(...xs)),180/Math.max(.0001,Math.max(...ys)-Math.min(...ys)));
const pts=stops.map(s=>[270+(s.longitude-(Math.min(...xs)+Math.max(...xs))/2)*scale,515-(s.latitude-(Math.min(...ys)+Math.max(...ys))/2)*scale]);
const total=(images.length+1)*2200;
function draw(ms){
 const i=Math.floor(ms/2200), f=ms/2200-i, end=i>=images.length;
 const img=images[Math.min(i,images.length-1)], k=Math.max(540/img.width,960/img.height);
 ctx.drawImage(img,(540-img.width*k)/2,(960-img.height*k)/2,img.width*k,img.height*k);
 const g=ctx.createLinearGradient(0,0,0,960);
 g.addColorStop(0,'#160d30a0');g.addColorStop(.35,end?'#160d30c0':'#160d3000');g.addColorStop(1,'#160d30f5');
 ctx.fillStyle=g;ctx.fillRect(0,0,540,960);ctx.fillStyle='white';
 ctx.font='bold 32px system-ui';ctx.fillText('Orvian',38,75);
 if(end && pts.length){
  const limit=(pts.length-1)*Math.min(1,f*1.4);
  ctx.lineWidth=5;ctx.strokeStyle='#B7F4EC';ctx.beginPath();
  pts.forEach(([x,y],j)=>{if(!j)ctx.moveTo(x,y);else if(j<=limit)ctx.lineTo(x,y);else if(j-1<limit){const [a,b]=pts[j-1];ctx.lineTo(a+(x-a)*(limit-j+1),b+(y-b)*(limit-j+1))}});
  ctx.stroke();pts.forEach(([x,y],j)=>{if(j<=limit){ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.fill()}});
 }
 ctx.font='bold 44px system-ui';ctx.fillText(title,38,790,463);
 ctx.font='26px system-ui';ctx.fillText(end?labels.summary:(stops[Math.floor(i*stops.length/images.length)]?.name||labels.memories),38,844,463);
 ctx.fillStyle='#FFFFFF60';ctx.fillRect(38,890,464,5);ctx.fillStyle='white';ctx.fillRect(38,890,464*Math.min(1,ms/total),5);
}
function fail(){btn.disabled=false;btn.textContent=labels.retry;window.ReactNativeWebView.postMessage('unsupported')}
Promise.all(images.map(img=>img.decode())).then(()=>{draw(0);btn.disabled=false;btn.textContent=labels.create}).catch(fail);
btn.onclick=async()=>{
 btn.disabled=true;
 let ac,stream;
 try{
  ac=new (window.AudioContext||window.webkitAudioContext)();await ac.resume();
  const mix=ac.createMediaStreamDestination();
  stream=canvas.captureStream(24);stream.addTrack(mix.stream.getAudioTracks()[0]);
  const mimeType=['video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  if(!mimeType)throw Error();
  const rec=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:1350000}),chunks=[];
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  rec.onerror=fail;
  rec.onstop=()=>{const f=new FileReader();f.onload=()=>{window.ReactNativeWebView.postMessage(f.result);btn.textContent=labels.again;btn.disabled=false};f.onerror=fail;f.readAsDataURL(new Blob(chunks,{type:mimeType.split(';')[0]}));stream.getTracks().forEach(t=>t.stop());ac.close()};
  rec.start();const start=performance.now();
  for(let i=0;i<total/275-2;i++){
   const t=ac.currentTime+.275*i,o=ac.createOscillator(),v=ac.createGain();
   o.frequency.value=[293.66,440,554.37,659.25,587.33,440,329.63,369.99,246.94,369.99,440,554.37,493.88,440,329.63,220][i%16];
   v.gain.setValueAtTime(.001,t);v.gain.exponentialRampToValueAtTime(.105,t+.024);v.gain.exponentialRampToValueAtTime(.001,t+.52);
   o.connect(v);v.connect(mix);v.connect(ac.destination);o.start(t);o.stop(t+.53);
  }
  function frame(t){if(t-start>=total){rec.stop();return}draw(Math.max(0,t-start));btn.textContent=labels.creating.replace('{n}',Math.floor((t-start)/total*100));requestAnimationFrame(frame)}
  requestAnimationFrame(frame);
 }catch{stream?.getTracks().forEach(t=>t.stop());ac?.close();fail()}
};
`;
