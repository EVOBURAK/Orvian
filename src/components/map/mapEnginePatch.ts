/*
 * "TÜRKİYE İÇİNDE Mİ" SÜZGECİ (25 Aralık 2026). MapLibre, `within` süzgecinde HER yazı için 6.892 köşeli ülke sınırını baştan
 * karo koordinatına çeviriyor (köşe başına tan + log). Şehir merkezindeki üç karonun hazırlanmasının 3,6 saniyesinin 2,7'si
 * buydu (ölçüldü, bilgisayar hızında; telefonda birkaç katı): navigasyon başlayınca ve yeni bir semte geçince harita
 * saniyelerce boş kalıyordu. Şimdi sınır bir kez projeksiyona, karo başına bir kez karo koordinatına çevrilir ve yalnız
 * karonun satırına değen, solunda kalmayan kenarlar denenir. Işın hep sağa gittiği için karar birebir aynıdır
 * (scripts/test-map-engine.mjs özgün kodla karşılaştırır; kütüphane yenilenince önce onu çalıştır).
 */
const evaluatePoint = 'if("MultiPolygon"===e.type){const s=Zn(e.coordinates,r,i),o=Wn(t.geometry(),n,r,i);if(!On(n,r))return !1;for(const t of o)if(!jn(t,s))return !1}return !0}(t,this.geometries);if("LineString"';
const evaluatePointFast = 'if("MultiPolygon"===e.type){const s=orvianTile(e,i);r[0]=s.box[0],r[1]=s.box[1],r[2]=s.box[2],r[3]=s.box[3];const o=Wn(t.geometry(),n,r,i);if(!On(n,r))return !1;for(const t of o)if(!jn(t,t[0]>=s.left&&t[1]>=s.top&&t[1]<=s.low?s.near:Zn(e.coordinates,[1/0,1/0,-1/0,-1/0],i)))return !1}return !0}(t,this.geometries);if("LineString"';
const withinClass = 'class Jn{constructor(t,e){this.type=Rt,this.geojson=t,this.geometries=e;}';
const tileBorder = `function orvianTile(e,i){
  const old=e.orvian;
  if(old&&old.z===i.z&&old.x===i.x&&old.y===i.y)return old;
  const world=old?old.world:e.coordinates.map((p)=>p.map((ring)=>{const a=new Float64Array(ring.length*2);ring.forEach((t,j)=>{a[2*j]=(180+t[0])/360;a[2*j+1]=(180-180/Math.PI*Math.log(Math.tan(Math.PI/4+t[1]*Math.PI/360)))/360;});return a;}));
  const k=Math.pow(2,i.z),box=[1/0,1/0,-1/0,-1/0],left=(i.x-1)*Bn,top=(i.y-1)*Bn,low=(i.y+2)*Bn,near=[];
  for(const p of world){
    const edges=[];
    for(const a of p){
      let before=null;
      for(let j=0;j<a.length;j+=2){
        const at=[Math.round(a[j]*k*Bn),Math.round(a[j+1]*k*Bn)];
        Ln(box,at);
        if(before&&(before[1]>=top||at[1]>=top)&&(before[1]<=low||at[1]<=low)&&(before[0]>=left||at[0]>=left))edges.push([before,at]);
        before=at;
      }
    }
    if(edges.length)near.push(edges);
  }
  return e.orvian={z:i.z,x:i.x,y:i.y,world,box,near,left,top,low};
}
`;

/** MapLibre kaynağına yukarıdaki hızlandırmayı ekler. Beklenen metin yoksa (kütüphane değişti) kaynak olduğu gibi kalır. */
export function patchMapEngine(source: string) {
  if (source.split(evaluatePoint).length !== 2 || source.split(withinClass).length !== 2) return source;
  return source.replace(withinClass, () => tileBorder + withinClass).replace(evaluatePoint, () => evaluatePointFast);
}
