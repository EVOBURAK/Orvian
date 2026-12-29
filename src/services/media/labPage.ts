/*
 * MEDYA ATÖLYESİ sayfası (MediaLab.tsx'teki gizli WebView). Fotoğrafı sunucuya gitmeden önce telefonda küçültür; ağa
 * çıkmaz. Kurulu sürümlerde yerel bir küçültme modülü yok, bu yüzden işi web motoru yapıyor.
 * Betikte ters tırnak ve dolar-süslü kullanma (şablon metni).
 */
const script = String.raw`
const send=m=>window.ReactNativeWebView.postMessage(JSON.stringify(m));
function read(uri){return new Promise((ok,no)=>{const x=new XMLHttpRequest();x.open('GET',uri);x.responseType='blob';
  x.onload=()=>x.response&&x.response.size?ok(x.response):no(Error('okunamadi'));x.onerror=()=>no(Error('okunamadi'));x.send()})}
const base64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]||'');r.onerror=()=>no(Error('okunamadi'));r.readAsDataURL(blob)});
// ── Fotoğraf: uzun kenarı sınırla, JPEG yap. Konum gibi gizli bilgiler (EXIF) dosyada kalmaz.
function jpeg(source,w,h,W,H,quality,bytes){
  const c=document.createElement('canvas');c.width=W;c.height=H;
  const g=c.getContext('2d',{alpha:false});g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.fillStyle='#fff';g.fillRect(0,0,W,H);
  g.drawImage(source,0,0,w,h,0,0,W,H);
  return (async()=>{for(let q=quality;;q-=.08){const out=await new Promise(r=>c.toBlob(r,'image/jpeg',q));
    if(!out)throw Error('kodlanamadi');if(out.size<=bytes||q<.4){c.width=c.height=1;return out}}})();
}
async function photo(job){
  const blob=await read(job.uri),url=URL.createObjectURL(blob);
  try{
    const img=new Image();img.src=url;await img.decode();
    const w=img.naturalWidth,h=img.naturalHeight,k=Math.min(1,job.side/Math.max(w,h));
    const W=Math.max(1,Math.round(w*k)),H=Math.max(1,Math.round(h*k));
    return {blob:await jpeg(img,w,h,W,H,job.quality,job.bytes),width:W,height:H,before:blob.size};
  }finally{URL.revokeObjectURL(url)}
}
window.run=async job=>{
  try{
    const {blob,...rest}=await photo(job);
    if(blob){const step=786432;for(let at=0;at<blob.size;at+=step)send({id:job.id,data:await base64(blob.slice(at,at+step))});rest.size=blob.size}
    send({id:job.id,done:rest});
  }catch(e){send({id:job.id,error:String(e&&e.message||e)})}
};
send({ready:true});
`;

// Sayfa yalnız cihazdaki dosyayı okur; ağa hiçbir istek çıkaramaz.
const policy = "default-src 'none';connect-src file: blob:;img-src blob:;style-src 'unsafe-inline';script-src 'unsafe-inline'";
export const labPage = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
  + '<meta http-equiv="Content-Security-Policy" content="' + policy + '">'
  + '<style>html,body{margin:0;background:transparent}</style><body><script>' + script + '</script></body>';
