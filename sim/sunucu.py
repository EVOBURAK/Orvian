# /ver/<komut> sıradaki komutu yazar, /komut uygulamaya "sayı:komut" döner.
from http.server import BaseHTTPRequestHandler, HTTPServer
durum = {'n': 0, 'k': ''}
class H(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith('/ver/'): durum['n'] += 1; durum['k'] = self.path[5:]
        govde = (f"{durum['n']}:{durum['k']}" if durum['k'] else '').encode()
        self.send_response(200); self.send_header('Content-Length', str(len(govde))); self.end_headers(); self.wfile.write(govde)
    def log_message(self, *a): pass
HTTPServer(('127.0.0.1', 9999), H).serve_forever()
