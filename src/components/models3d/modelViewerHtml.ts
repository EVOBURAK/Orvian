/**
 * Sketchfab görüntüleyicisini açan sayfa (yalnız kişi "3D gez"e basınca yüklenir). `dnt`: görüntüleyicinin ölçüm ve izleme kodları kapalı.
 * Doku boyu telefon belleğine göre sınırlı. Logo ve bilgi çubuğu Sketchfab koşulu gereği görünür kalır.
 * Modellerin açılış açısı geniş ekrana göre ayarlı: dar ekranda kamera geri çekilir, `inside` (iç mekân) olanlarda çekilmez.
 */
export const modelViewerHtml = (uid: string, { spin, inside }: { spin: boolean; inside: boolean }) => `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body{margin:0;height:100%;background:#0E1218;overflow:hidden}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head><body>
<iframe id="v" allow="autoplay; fullscreen" allowfullscreen></iframe>
<script>
var home, view;
function say(type, value) { window.ReactNativeWebView.postMessage(JSON.stringify({ type: type, value: value })); }
function fit(camera) {
  var far = ${inside ? '1' : 'Math.min(1.9, Math.max(1, 1.25 * innerHeight / innerWidth))'};
  return { target: camera.target, position: camera.position.map(function (value, axis) { return camera.target[axis] + (value - camera.target[axis]) * far; }) };
}
function begin() {
  if (!window.Sketchfab) { say('error'); return; }
  new Sketchfab('1.12.1', document.getElementById('v')).init(${JSON.stringify(uid)}, {
    autostart: 1, autospin: ${spin && !inside ? 0.12 : 0}, camera: 0, dnt: 1, ui_theme: 'dark', ui_stop: 0, annotations_visible: 0, max_texture_size: 2048,
    success: function (api) {
      view = api;
      api.addEventListener('modelLoadProgress', function (event) { say('progress', event && event.progress); });
      api.addEventListener('viewerready', function () {
        api.getCameraLookAt(function (error, camera) {
          if (!error) { home = fit(camera); api.setCameraLookAt(home.position, home.target, 0); }
          setTimeout(function () { say('ready'); }, 160);
        });
      });
      api.start();
    },
    error: function () { say('error'); }
  });
}
function goHome() { if (view && home) view.setCameraLookAt(home.position, home.target, 1.2); }
</script>
<script src="https://static.sketchfab.com/api/sketchfab-viewer-1.12.1.js" onload="begin()" onerror="say('error')"></script>
</body></html>`;
