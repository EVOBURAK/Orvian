# Köy, kasaba, semt ve meydan için harita iğnesi (öbür iğnelerle aynı biçim ve renkler).
# Çıktı: assets/cartoon-hd/village@3x.png (120x120) ve src/data/cartoonMapImages.ts içindeki 64x64 webp kopyası.
# Kullanım: python scripts/build-village-pin.py   (Pillow ve Chrome gerekir)
import base64, io, os, re, subprocess, tempfile
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
PIN = 'M59.5 114.5 C57.2 114.5 55.4 113.4 53.8 111.8 L25.6 85.4 A44.6 44.6 0 1 1 93.4 85.4 L65.2 111.8 C63.6 113.4 61.8 114.5 59.5 114.5 Z'

def house(x, y, w, h, roof):
    top = y - h * .72
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#FFE9CC"/><rect x="{x}" y="{y}" width="{w}" height="3" fill="#F3CDA3"/>'
            f'<path d="M{x-3.4} {y+1} L{x+w/2} {top} L{x+w+3.4} {y+1} Z" fill="{roof}" stroke="{roof}" stroke-width="2" stroke-linejoin="round"/>')

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="960" height="960" viewBox="0 0 120 120">
<defs><clipPath id="p"><path d="{PIN}"/></clipPath></defs>
<g transform="translate(-3.57 -7.02) scale(1.06)">
<path d="{PIN}" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
<g clip-path="url(#p)">
<rect width="120" height="120" fill="#38C9A8"/><path d="M0 0H120V40Q60 10 0 52Z" fill="#4AD3B3"/>
<path d="M36 27a5 5 0 0 1 9-3a6.500 6.500 0 0 1 12 2a4.500 4.500 0 0 1 1 9H37a4 4 0 0 1-1-8Z" fill="#FFF6E9"/>
<path d="M22 72 L29 48 L36 72ZM84 72L91.500 44L99 72Z" fill="#12907B"/><path d="M17 74 L22.500 57 L28 74ZM92 74 L98 55 L104 74Z" fill="#0E7C6C"/>
{house(33, 57, 21, 19, '#FF7257')}{house(68, 59, 19, 17, '#FF9B4A')}{house(49, 48, 23, 28, '#F25C4B')}
<rect x="56.500" y="62" width="8" height="14" rx="4" fill="#5B34A0"/><rect x="55" y="52.500" width="4.600" height="5" rx="1" fill="#7A54C7"/><rect x="61.600" y="52.500" width="4.600" height="5" rx="1" fill="#7A54C7"/>
<rect x="40.500" y="63.500" width="6" height="6" rx="1" fill="#7A54C7"/><rect x="74.500" y="65" width="6" height="5.500" rx="1" fill="#7A54C7"/>
<path d="M0 75 Q60 68 120 75 V120 H0Z" fill="#4FD08C"/><ellipse cx="34" cy="78" rx="11" ry="6.500" fill="#23B487"/><ellipse cx="88" cy="78" rx="11" ry="6.500" fill="#23B487"/>
<path d="M0 92 Q60 78 120 92 V120 H0Z" fill="#7B4CC4"/><path d="M0 100 Q60 86 120 100 V120 H0Z" fill="#6A3EB2"/>
</g></g></svg>'''
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    page = os.path.join(tmp, 'p.html'); shot = os.path.join(tmp, 'p.png')
    open(page, 'w', encoding='utf-8').write('<!doctype html><style>*{margin:0}svg{display:block}</style>' + svg)
    subprocess.run([CHROME, '--headless=new', '--hide-scrollbars', '--default-background-color=00000000', '--user-data-dir=' + os.path.join(tmp, 'u'),
                    '--window-size=960,960', '--screenshot=' + shot, 'file:///' + page.replace('\\', '/')], check=True, capture_output=True, timeout=60)
    art = Image.open(shot).convert('RGBA')
art.resize((120, 120), Image.LANCZOS).save(os.path.join(ROOT, 'assets/cartoon-hd/village@3x.png'), optimize=True)
buf = io.BytesIO(); art.resize((64, 64), Image.LANCZOS).save(buf, 'WEBP', quality=82, method=6)
path = os.path.join(ROOT, 'src/data/cartoonMapImages.ts')
text = open(path, encoding='utf-8', newline='').read()
row = "  village: 'data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode() + "',\r\n"
text = re.sub(r"  village: '[^']*',\r\n", '', text).replace('} as const;', row + '} as const;')
open(path, 'w', encoding='utf-8', newline='').write(text)
