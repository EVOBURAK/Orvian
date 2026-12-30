# 13 inç iPad mağaza görselleri (2064x2752): python scripts/store-ipad.py <klasör> [dil…]
# <klasör>/ham/<dil>/1..4.png ham ekranlar (Keşfet, Harita, Geziler, Profil; durum çubuğunda başka sistemin simgesi olmasın) → <klasör>/hazir/<dil>/1..4.jpg
import json,os,subprocess,sys
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
S=os.path.abspath(sys.argv[1]).replace(os.sep,'/'); R=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); O=S+'/hazir'
src=open(R+'/scripts/store-screens.mjs',encoding='utf-8').read(); block=src[src.index('const titles = {'):src.index('/** Zodiak')]
titles=json.loads(subprocess.run(['node','-e',block+';console.log(JSON.stringify(titles))'],capture_output=True,encoding='utf-8').stdout)
face={'ja':'"Yu Gothic UI"','zh':'"Microsoft YaHei"','ko':'"Malgun Gothic"','ar':'"Segoe UI"'}
line='<svg viewBox="0 0 2064 2752" preserveAspectRatio="none">%s</svg>'
wave=line%'<path d="M-60 900C190 980 240 1290 120 1560S60 2240 420 2480" fill="none" stroke="#5B9BFF" stroke-width="12" opacity=".75"/><path d="M2130 700C1900 860 1890 1220 1990 1480S1960 2280 1700 2560" fill="none" stroke="#5B9BFF" stroke-width="12" opacity=".75"/>'
stamp=line%('<g fill="none" stroke="#2B4C86" stroke-width="7" opacity=".2"><circle cx="150" cy="620" r="190"/><circle cx="150" cy="620" r="150"/><path d="M20 560h260M10 620h280M20 680h260"/><circle cx="1950" cy="2100" r="230"/><circle cx="1950" cy="2100" r="184"/><path d="M1790 2040h320M1780 2100h340M1790 2160h320"/><rect x="1770" y="430" width="360" height="250" rx="24" transform="rotate(12 1950 555)"/><rect x="-90" y="2230" width="380" height="260" rx="24" transform="rotate(-14 100 2360)"/></g>')
frames=[(0,'#fff','linear-gradient(180deg,#1846B4 0%,#2A66DC 46%,#8FB8F5 78%,#F6D7B8 100%)',''),(2,'#fff','radial-gradient(1500px 1500px at 50% 60%,#2C6BE6,#123A99)',wave),
 (3,'#0F2A5C','linear-gradient(180deg,#D3E8FE 0%,#EAF4FF 48%,#9FD2EE 100%)',''),(5,'#0F2A5C','linear-gradient(180deg,#FBF5E9,#F1E6D1)',stamp)]
def page(l):
    f=face.get(l,'"Segoe UI Variable Display"'); raw='es' if l=='es-MX' else l; rows=''
    for n,(i,c,bg,art) in enumerate(frames,1):
        rows+=f'<section style="background:{bg}">{art}<h1 dir="{"rtl" if l=="ar" else "ltr"}" style="color:{c}"><span>{titles[l][i]}</span></h1><div class="d"><img src="ham/{raw}/{n}.png"></div></section>'
    return f'''<!doctype html><html lang="{l}"><meta charset=utf-8><style>*{{margin:0;box-sizing:border-box}}section{{width:2064px;height:2752px;position:relative;overflow:hidden}}svg{{position:absolute;inset:0;width:100%;height:100%}}
h1{{position:absolute;left:120px;right:120px;top:40px;height:410px;display:flex;align-items:center;justify-content:center;text-align:center;font:700 122px/1.16 {f},"Segoe UI",sans-serif;letter-spacing:{'0' if l in face else '-.02em'};text-wrap:balance;word-break:{'auto-phrase' if l=='ja' else 'keep-all' if l=='ko' else 'normal'}}}
.d{{position:absolute;left:182px;top:468px;width:1700px;padding:34px;border-radius:96px;background:#0B0D12;box-shadow:0 0 0 5px #4A505C,0 0 0 9px #1B1E25,0 60px 120px rgba(8,20,56,.42),0 14px 34px rgba(8,20,56,.3)}}.d img{{display:block;width:1632px;height:2176px;border-radius:62px}}</style>{rows}
<script>onload=()=>{{for(const h of document.querySelectorAll('h1')){{let s=122;const t=h.firstChild;while((t.offsetHeight>330||t.offsetWidth>1800)&&s>70){{s-=3;h.style.fontSize=s+'px'}}}}}}</script>'''
def run(l):
    os.makedirs(f'{O}/{l}',exist_ok=True); open(f'{S}/{l}.html','w',encoding='utf-8').write(page(l))
    subprocess.run(['C:/Program Files/Google/Chrome/Application/chrome.exe','--headless=new','--hide-scrollbars','--allow-file-access-from-files',f'--user-data-dir={S}/p-{l}','--window-size=2064,11008','--virtual-time-budget=4000',f'--screenshot={S}/{l}.png',f'file:///{S}/{l}.html'],capture_output=True,timeout=100)
    im=Image.open(f'{S}/{l}.png').convert('RGB'); assert im.size==(2064,11008),im.size
    for i in range(4): im.crop((0,i*2752,2064,(i+1)*2752)).save(f'{O}/{l}/{i+1}.jpg',quality=92,subsampling=0)
if __name__=='__main__':
    with ThreadPoolExecutor(2) as e: list(e.map(run,sys.argv[2:]))
