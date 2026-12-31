// Original Orvian travel marks. Regenerate with Node and @resvg/resvg-js 2.6.2
// on NODE_PATH. Only the transparent PNGs ship to devices.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { Resvg } = createRequire(import.meta.url)('@resvg/resvg-js');
const output = fileURLToPath(new URL('../assets/orvian/marks', import.meta.url));
mkdirSync(output,{recursive:true});
const blue='#173F88', navy='#102E60', pine='#066362', snow='#FFFDF4';
const colors = {
  sea:['#67E8F6','#149BF4','#2556C9'], ink:['#4387E7','#245AC4','#102E70'],
  teal:['#65F2C6','#14BD9F','#00867D'], amber:['#FFE48A','#FFB830','#FF851E'],
  fire:['#FFA773','#FF7044','#D83843'], violet:['#BEA0FF','#8A65EE','#5B3BC4'],
  paper:['#FFFEF1','#FFF2D7','#FFC689'], ice:['#FFFFFF','#E6F8FF','#95C8FC'],
};
const defs=Object.entries(colors).map(([id,c])=>'<linearGradient id="'+id+'" x1=".2" y1="0" x2=".67" y2="1">'+c.map((v,i)=>'<stop offset="'+i/2+'" stop-color="'+v+'"/>').join('')+'</linearGradient>').join('');
const fill=c=>colors[c]?'url(#'+c+')':c;
const path=(d,c)=>'<path fill="'+fill(c)+'" d="'+d+'"/>';
const line=(d,c,w=5)=>'<path fill="none" stroke="'+fill(c)+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round" d="'+d+'"/>';
const dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill(c)+'"/>';
const rect=(x,y,w,h,r,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill(c)+'"/>';
const wrap=(s,at)=>'<g transform="'+at+'">'+s+'</g>';
const star=(x,y,r,c=snow)=>wrap(path('M0 -10 Q1 -1 10 0 Q1 1 0 10 Q-1 1 -10 0 Q-1 -1 0 -10Z',c),'translate('+x+' '+y+') scale('+r/10+')');
const sun=(x,y,r)=>dot(x,y,r,'amber');
const pin=(x,y,s,c='fire',center=snow)=>wrap(path('M0 26C-4 26 -20 7 -20 -6A20 20 0 1 1 20 -6C20 7 4 26 0 26',c)+dot(0,-6,8,center),'translate('+x+' '+y+') scale('+s+')');
const wheel=(x,y,r)=>dot(x,y,r,navy)+dot(x,y,r-5,'ice')+dot(x,y,3,blue);
const tree=(x,y,s)=>wrap(rect(-3,0,6,22,2,'#9C533D')+path('M0-25L-13-3H-8L-17 12H17L8-3H13Z','teal'),'translate('+x+' '+y+') scale('+s+')');
const ridge=path('M4 76L34 23Q39 14 45 23L59 45L68 33Q72 28 76 35L97 76Q100 83 90 83H11Q0 83 4 76','teal')
  +path('M39 19L73 83H33L50 56Z','#078481')+path('M21 46L34 23Q39 14 45 23L60 46L49 42L40 50L31 41Z','ice');
const cross=line('M50 29V69 M30 49H70',navy,12);
const plus=path('M39 8Q50 -2 61 8L73 11Q86 13 88 27L91 38Q103 49 91 61L88 73Q86 87 72 89L61 92Q50 102 39 92L27 89Q14 87 12 73L9 61Q-3 49 9 38L12 27Q14 13 27 11Z','amber')
 +dot(50,49,37,'#FFE387')+dot(50,49,33,'amber')
 +path('M50 3L56 17H44ZM50 96L44 82H56ZM4 49L18 43V55ZM96 49L82 55V43Z',snow)
 +wrap(cross,'translate(0 2)')+line('M50 29V69 M30 49H70',snow,11);
const marks={
  groups: sun(51,20,16)+pin(31,52,1.32,'sea')+pin(68,52,1.32,'teal')+
    path('M22 80L43 56Q50 48 56 56L78 80Q81 85 74 85H26Q19 85 22 80','ink')+
    path('M33 67L43 56Q50 48 56 56L67 67L57 65L50 72L43 65Z',snow),
  plus,
  ask: path('M8 43Q8 11 50 11Q94 11 94 48Q94 84 54 84H45L25 96Q20 99 21 92L23 78Q8 70 8 43','ink')
    +path('M17 50L19 16Q19 9 26 13L41 25Q50 23 59 25L74 13Q81 9 81 16L83 50Q85 76 50 76Q15 76 17 50','ice')
    +path('M17 47L19 16Q19 9 26 13L41 25Q34 42 17 47M59 25L74 13Q81 9 81 16L83 47Q66 42 59 25','amber')
    +dot(35,50,7,'sea')+dot(65,50,7,'amber')+dot(36,50,4,navy)+dot(64,50,4,navy)+line('M46 62Q50 66 54 62',navy,4)+star(88,18,12,'#FFB338'),
  plan: rect(12,16,76,75,15,'ink')+rect(12,11,76,72,15,'ice')+path('M12 37V26Q12 11 27 11H73Q88 11 88 26V37Z','fire')+line('M31 9V23 M68 9V23',navy,8)+line('M33 57L45 68L67 47','teal',9),
  route: path('M5 36L33 24L67 36L94 24V78L67 90L33 78L5 90Z','teal')+path('M33 24L67 36V90L33 78Z','ice')+line('M17 72Q22 53 41 61T72 49',blue,6)+dot(17,72,7,snow)+pin(73,30,1.06),
  stay: rect(7,40,84,37,8,'ink')+rect(12,26,32,21,8,'ice')+rect(48,29,44,27,9,'teal')+line('M9 22V81 M90 56V81',navy,8)+rect(8,49,84,14,5,'sea')+star(69,14,12,'#FFAB26'),
  offline: path('M22 70A18 18 0 0 1 21 34A29 29 0 0 1 77 32A19 19 0 0 1 77 70Z','sea')+line('M50 32V81M30 62L50 82L70 62',snow,11)+line('M50 40V85M32 67L50 85L68 67',blue,8),
  compare:rect(9,10,82,82,17,'ink')+rect(17,19,27,63,6,'ice')+rect(53,19,29,63,6,'teal')+line('M25 42H35M25 54H35',blue,5)+line('M60 47L66 53L76 40',snow,5),
  look: path('M6 37L48 13L94 37L51 62Z','violet')+path('M6 51L17 45L51 64L83 45L94 51L51 77Z','sea')+path('M6 66L17 60L51 79L83 60L94 66L51 92Z','teal')+star(55,33,14),
  faq: path('M6 45Q6 9 51 9Q94 9 94 45Q94 81 50 81L25 94L27 77Q6 69 6 45','violet')+line('M36 35C37 15 70 20 63 38Q61 42 52 47Q49 49 49 53',snow,8)+dot(49,66,5,snow),
  dag:sun(69,23,14)+ridge+tree(78,73,.83),
  yuruyus:line('M25 39L14 71M80 34L87 83',navy,5)+rect(17,26,24,34,10,'fire')+dot(56,16,11,'amber')+line('M48 48L62 61L66 86M46 46L39 65L21 81',blue,10)+line('M45 34L43 51','teal',20)+line('M46 32L62 47L80 40',pine,8),
  kamp:sun(25,25,13)+tree(78,40,1.3)+path('M4 82L35 24L72 35L97 82Z','fire')+path('M4 82L35 24L66 82Z','amber')+path('M20 82L35 48L51 82Z',navy)+line('M8 83H93',pine,5),
  bisiklet:wheel(23,65,19)+wheel(77,65,19)+line('M23 65L39 39L51 65H23M51 65L67 36H39L34 26','teal',6)+line('M77 65L62 20H76 M27 26H40',blue,6)+sun(51,65,6),
  motosiklet:wheel(23,69,17)+wheel(78,69,17)+line('M78 68L58 23H48M23 67L49 57',navy,7)+path('M7 32L36 41Q44 26 65 36L71 46L55 70H37L30 53L10 48Z','fire')+line('M15 34L35 39',blue,7)+sun(75,33,9),
  karavan:rect(6,19,88,56,15,'paper')+path('M6 50H94V66Q94 76 84 76H16Q6 76 6 66Z','teal')+rect(15,27,26,18,5,blue)+rect(47,27,17,43,5,'fire')+rect(70,27,19,18,5,'sea')+wheel(24,76,11)+wheel(76,76,11)+line('M19 15H62',navy,5),
  foto:rect(6,26,88,58,14,'ink')+rect(29,13,42,26,9,navy)+rect(6,29,88,20,5,'sea')+dot(49,54,25,navy)+dot(49,54,18,'teal')+dot(49,54,11,'ink')+dot(44,49,5,snow)+star(85,21,13,'#FFB421'),
  tarih:path('M7 36L50 9L93 36Z','fire')+rect(10,34,80,10,4,'amber')+[17,43,69].map(x=>rect(x,43,14,36,3,'paper')+rect(x,43,5,36,2,'#F6AD56')).join('')+rect(10,76,80,8,3,'amber')+rect(5,84,90,7,3,'#BA5736')+dot(50,27,6,snow),
  lezzet:line('M29 36Q39 28 31 16M48 36Q57 26 49 9M67 36Q76 26 68 16','fire',6)+rect(26,76,48,12,6,navy)+path('M6 45H94Q89 81 50 81Q12 81 6 45','sea')+rect(5,42,90,9,4,'amber')+line('M24 60Q31 70 43 71',snow,4),
  deniz:sun(74,23,15)+path('M13 56L48 7V56Z','fire')+path('M55 19V56H83Z','amber')+path('M9 62H91L77 80H23Z',blue)+line('M8 83Q18 74 29 82T50 82T71 82T92 82','teal',8),
  kis:dot(50,50,42,'sea')+[0,60,120,180,240,300].map(a=>wrap(line('M50 50V17M39 23L50 33L61 23',snow,5),'rotate('+a+' 50 50)')).join('')+dot(50,50,7,snow),
  aile:dot(25,32,14,'fire')+dot(75,32,14,'teal')+rect(5,49,40,33,15,'fire')+rect(55,49,40,33,15,'teal')+dot(50,48,15,snow)+dot(50,48,11,'amber')+rect(32,60,36,29,13,'ink')+star(50,74,9),
  open:line('M29 48V31C29 4 70 4 70 27',navy,10)+rect(15,39,70,50,15,'teal')+dot(50,59,8,snow)+line('M50 60V71',snow,7),
  popular:path('M51 4C71 22 62 36 70 44L81 30C102 71 75 94 50 94C13 94 0 54 26 29L30 47Q44 41 51 4','fire')+path('M54 45C44 62 32 61 32 76C32 98 69 98 69 75Q69 63 54 45','amber'),
  local:rect(9,76,82,13,7,'teal')+pin(50,43,1.44,'fire'),
  history:dot(50,50,43,'ink')+dot(50,50,33,'ice')+line('M50 28V51L66 61',blue,8)+dot(50,50,6,'fire'),
  compose:rect(7,18,72,72,20,'sea')+rect(17,28,52,52,13,'ice')+path('M32 65L37 46L74 8Q82 1 90 10Q98 18 91 25L53 62Z','amber')+path('M32 65L37 46L53 62Z',navy)+path('M67 15L75 7Q83 0 91 9Q99 17 92 24L84 32Z','fire'),
  meet:rect(7,14,86,73,15,'ink')+rect(7,9,86,40,15,'fire')+rect(7,34,86,47,10,'ice')+line('M29 8V19M70 8V19',blue,8)+dot(37,48,10,'ink')+dot(64,48,10,'teal')+rect(19,61,34,17,8,'ink')+rect(48,61,34,17,8,'teal'),
  grid:rect(7,7,39,39,12,'sea')+rect(53,7,39,39,12,'teal')+rect(7,53,39,39,12,'amber')+rect(53,53,39,39,12,'violet'),
  diger:dot(50,50,43,'ink')+dot(50,50,34,'ice')+path('M21 79L39 39L79 21L61 61Z','fire')+path('M21 79L39 39L61 61Z',blue)+dot(50,50,6,snow),
};
const svg=(body,w=100,h=100)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"><defs>'+defs+'</defs>'+body+'</svg>';
const png=(body,size)=>new Resvg(body,{fitTo:{mode:'width',value:size}}).render().asPng();
if(process.argv[3]) mkdirSync(process.argv[3],{recursive:true});
for(const [name,mark] of Object.entries(marks)){
  if(process.argv[3]) writeFileSync(join(process.argv[3],name+'.svg'),svg(mark));
  writeFileSync(join(output,name+'.png'),png(svg(mark),name==='plus'?336:160));
}
if(process.argv[2]){
 const sheet=Object.values(marks).map((body,i)=>wrap(body,'translate('+(18+(i%6)*116)+' '+(18+Math.floor(i/6)*118)+')')).join('');
 writeFileSync(process.argv[2],png(svg(rect(0,0,716,610,32,'#F0F5FF')+sheet,716,610),1432));
}

