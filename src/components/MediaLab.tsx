import { File, Paths } from 'expo-file-system';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import type { WebView as WebViewInstance } from 'react-native-webview';
import { bindLab, labFile, labFolder, nextTask, type LabResult, type LabTask } from '../services/media/lab';
import { labPage } from '../services/media/labPage';

type Message = { ready?: boolean; id?: number; data?: string; done?: LabResult; error?: string };

/** İş bitince sayfa bu kadar daha açık kalır (art arda gelen fotoğraflar beklemesin). */
const idleMs = 20_000;
/** Bu kadar saniye hiç haber gelmezse iş takılmış sayılır. Uygulama arkadayken sayaç da durur. */
const patience = 25;

/** Uygulamanın kökünde bir kez durur; iş yokken hiçbir şey çizmez. */
export function MediaLabHost() {
  const [run, setRun] = useState<{ key: number; open: boolean }>({ key: 0, open: false });
  const view = useRef<WebViewInstance<object>>(null);
  const task = useRef<LabTask | undefined>(undefined);
  const ready = useRef(false);
  const quiet = useRef(0);
  const output = useRef<{ file: File; writes: Promise<void> } | undefined>(undefined);
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const start = useCallback(() => {
    if (!task.current || !ready.current) return;
    quiet.current = 0;
    view.current?.injectJavaScript('window.run(' + JSON.stringify({ id: task.current.id, ...task.current.job }) + ');true;');
  }, []);
  const take = useCallback(() => {
    if (task.current) return;
    task.current = nextTask();
    clearTimeout(idle.current);
    if (!task.current) {
      idle.current = setTimeout(() => { ready.current = false; setRun((value) => ({ ...value, open: false })); }, idleMs);
      return;
    }
    output.current = undefined;
    quiet.current = 0;
    setRun((value) => (value.open ? value : { key: value.key + 1, open: true }));
    start();
  }, [start]);
  /** Sayfa takıldı, çöktü ya da işten vazgeçildi: sayfa kapatılır, sıradaki iş temiz sayfada başlar. */
  const restart = useCallback((reason: string) => {
    const failed = task.current;
    task.current = undefined;
    ready.current = false;
    setRun((value) => ({ key: value.key + 1, open: value.open }));
    failed?.fail(new Error(reason));
    take();
  }, [take]);

  useEffect(() => {
    const release = bindLab(take);
    const timer = setInterval(() => {
      if (!task.current) return;
      if (task.current.signal?.aborted) { restart('İptal edildi'); return; }
      quiet.current += 0.5;
      if (quiet.current > patience) restart('takıldı');
    }, 500);
    return () => { release(); clearInterval(timer); clearTimeout(idle.current); task.current?.fail(new Error('atölye kapandı')); };
  }, [restart, take]);

  const onMessage = useCallback((text: string) => {
    let message: Message;
    try { message = JSON.parse(text) as Message; } catch { return; }
    if (message.ready) { ready.current = true; start(); return; }
    const current = task.current;
    if (!current || message.id !== current.id) return;
    quiet.current = 0;
    if (message.data) {
      if (!output.current) {
        const file = labFile();
        file.create({ overwrite: true });
        output.current = { file, writes: Promise.resolve() };
      }
      // Parçalar sırayla dosyaya eklenir; yazma arka planda.
      const { file, writes } = output.current;
      const data = message.data;
      output.current.writes = writes.then(() => file.write(data, { encoding: 'base64', append: true }));
      output.current.writes.catch(() => undefined);
    }
    if (message.error !== undefined) {
      task.current = undefined;
      current.fail(new Error(message.error));
      take();
    }
    if (message.done) {
      const made = output.current, result = message.done;
      task.current = undefined;
      (made?.writes ?? Promise.resolve()).then(() => {
        if (made && made.file.size !== result.size) throw new Error('dosya eksik');
        current.done({ ...result, uri: made?.file.uri });
      }).catch((reason: unknown) => current.fail(reason instanceof Error ? reason : new Error('dosya yazılamadı')));
      take();
    }
  }, [start, take]);

  if (!run.open) return null;
  return <Page key={run.key} view={view} onMessage={onMessage} onLost={() => restart('sayfa kapandı')} />;
}

function Page({ view, onMessage, onLost }: { view: React.RefObject<WebViewInstance<object> | null>; onMessage: (text: string) => void; onLost: () => void }) {
  const { WebView } = require('react-native-webview') as typeof import('react-native-webview');
  const uri = useMemo(() => {
    const file = new File(labFolder(), 'atolye.html');
    file.create({ overwrite: true });
    file.writeSync(labPage);
    return file.uri;
  }, []);
  // iOS: sayfa ile okunacak dosyalar aynı izin klasöründe olmalı (uygulamanın kendi kabı).
  const container = Platform.OS === 'ios' ? Paths.document.uri.replace(/Documents\/?$/, '') : undefined;
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.hidden}>
    <WebView<object> ref={view} source={{ uri }} originWhitelist={['*']} javaScriptEnabled
      allowFileAccess allowFileAccessFromFileURLs allowUniversalAccessFromFileURLs allowingReadAccessToURL={container}
      onShouldStartLoadWithRequest={(request) => request.url === uri || request.url === 'about:blank'}
      onMessage={(event) => onMessage(event.nativeEvent.data)} onError={onLost} onRenderProcessGone={onLost} onContentProcessDidTerminate={onLost}
      style={styles.page} />
  </View>;
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', left: 0, bottom: 0, width: 4, height: 4, opacity: 0.01, overflow: 'hidden' },
  page: { flex: 1, backgroundColor: 'transparent' },
});
