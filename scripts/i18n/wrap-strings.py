"""Dil desteği kod dönüştürücü (12 Aralık 2026).
Seçilen .tsx dosyalarında kullanıcıya görünen sabit Türkçe metinleri t('...') içine alır:
  <Text ...>Metin</Text>  ·  title="Metin" gibi öznitelikler  ·  Alert.alert('Başlık', 'Metin', ...)
Kullanım: python scripts/i18n/wrap-strings.py [--dry] dosya...
"""
import re, sys, os

ATTRS = r'(title|label|accessibilityLabel|accessibilityHint|placeholder|subtitle|detail|hint|message|description|actionLabel|caption|eyebrow|heading|kicker|emptyText|confirmLabel|cancelLabel|buttonLabel|header|footer|note)'
LETTER = re.compile(r'[A-Za-zÇĞİÖŞÜçğıöşüâîû]')
TEXT_TAGS = r'(?:Text|Animated\.Text)'

def esc(s):
    return s.replace('\\', '\\\\').replace("'", "\\'")

def good(s):
    s = s.strip()
    if not s or not LETTER.search(s): return False
    # Kimlik gibi görünenleri atla (kebab/snake/nokta, tamamı küçük harf tek kelime İngilizce kod adları).
    if re.fullmatch(r'[a-z0-9]+([-_./:][a-z0-9]+)+', s): return False
    if re.fullmatch(r'[a-z][a-zA-Z0-9]*', s) and not re.search(r'[çğıöşü]', s): return False
    return True

def wrap(src):
    count = 0
    def text_node(m):
        nonlocal count
        open_tag, body, close = m.group(1), m.group(2), m.group(3)
        if not good(body) or '&' in body: return m.group(0)
        lead = body[:len(body) - len(body.lstrip())]
        trail = body[len(body.rstrip()):]
        count += 1
        return open_tag + lead + "{t('" + esc(body.strip()) + "')}" + trail + close
    src = re.sub(r'(<' + TEXT_TAGS + r'\b[^<>]*?>)([^<>{}\n]+)(</' + TEXT_TAGS + r'>)', text_node, src)
    def attr(m):
        nonlocal count
        name, value = m.group(2), m.group(3)
        if not good(value): return m.group(0)
        count += 1
        return m.group(1) + name + "={t('" + esc(value) + "')}"
    src = re.sub(r'(\s)' + ATTRS + r'="([^"\n{}]+)"', attr, src)
    def alert(m):
        nonlocal count
        count += 1
        a = m.group(1)
        rest = m.group(2)
        out = "Alert.alert(t('" + a + "')"
        m2 = re.match(r"(\s*,\s*)'((?:[^'\\\n]|\\.)*)'(?=\s*[,)])", rest)
        if m2:
            out += m2.group(1) + "t('" + m2.group(2) + "')"
            rest = rest[m2.end():]
        return out + rest
    src = re.sub(r"Alert\.alert\('((?:[^'\\\n]|\\.)*)'([^\n]*)", alert, src)
    return src, count

def ensure_import(src, path):
    if re.search(r"import \{[^}]*\bt\b[^}]*\} from '[./]*i18n'", src): return src
    rel = os.path.relpath(os.path.join('src', 'i18n'), os.path.dirname(path)).replace('\\', '/')
    if not rel.startswith('.'): rel = './' + rel
    line = "import { t } from '" + rel + "';"
    imports = list(re.finditer(r"^import [^;]+;\s*$", src, re.M))
    if not imports: return line + '\n' + src
    end = imports[-1].end()
    return src[:end] + '\n' + line + src[end:]

dry = '--dry' in sys.argv
total = 0
for path in [a for a in sys.argv[1:] if not a.startswith('--')]:
    raw = open(path, 'rb').read().decode('utf-8')
    crlf = '\r\n' in raw
    src = raw.replace('\r\n', '\n')
    out, n = wrap(src)
    if n and re.search(r'(^|[^\w.])t\s*=|\bconst t\b|\(t\)|\bt =>|\(t,|, t\)', out):
        print('UYARI: t adı zaten kullanılıyor:', path)
    total += n
    if n and not dry:
        out = ensure_import(out, path)
        if crlf: out = out.replace('\n', '\r\n')
        open(path, 'wb').write(out.encode('utf-8'))
    print(n, path)
print('toplam', total)
