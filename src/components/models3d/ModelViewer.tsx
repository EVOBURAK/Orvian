import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';
import { pin } from '../../appearance/darkColors';
import { PinnedStatusBar } from '../../appearance/pinned';
import { modelPage, modelPreview, type ModelSite } from '../../data/placeModels';
import { t, tx } from '../../i18n';
import { haptics } from '../../services/haptics';
import { openWebUrl } from '../../services/safeUrl';
import { fonts } from '../../theme';
import { Modal } from '../Modal';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { TravelButton, TravelIconButton } from '../TravelUI';
import { modelViewerHtml } from './modelViewerHtml';

/*
 * 3D GEZ (31 Aralık 2026, kullanıcı: "o mekânı 3 boyutlu göreceksin", "modeli olanlarda").
 * Yerin gerçek 3B modeli tam ekranda döner; parmakla çevrilir, yaklaşılır. Aynı yerin birden çok modeli varsa altta seçilir.
 * Yükleme, hata ve yeniden deneme burada; görüntüleyici Sketchfab'in kendisi (modelViewerHtml.ts).
 */
const SLOW = 40_000;
/** Sayfanın kendi adresi: görüntüleyici hangi uygulamadan açıldığını doğru görür. */
const PAGE = 'https://orvian-api.burakhusta.workers.dev/';

export function ModelViewer({ site, visible, onClose }: { site: ModelSite | undefined; visible: boolean; onClose: () => void }) {
  return <Modal visible={visible && Boolean(site)} animationType="fade" presentationStyle="overFullScreen" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
    {site ? <Viewer key={site.name} site={site} onClose={onClose} /> : null}
  </Modal>;
}

function Viewer({ site, onClose }: { site: ModelSite; onClose: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const web = useRef<WebView<object>>(null);
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const cover = useRef(new Animated.Value(1)).current;
  const progress = useRef(new Animated.Value(0.04)).current;
  const model = site.models[index];
  const source = useMemo(() => ({ html: modelViewerHtml(model.uid, { spin: !reduce, inside: /[iİ]çeriden/.test(model.title ?? '') }), baseUrl: PAGE }), [model.title, model.uid, reduce]);

  const restart = useCallback((next: number) => {
    setIndex(next);
    setState('loading');
    setAttempt((count) => count + 1);
    cover.stopAnimation();
    cover.setValue(1);
    progress.stopAnimation();
    progress.setValue(0.04);
  }, [cover, progress]);

  // Cevap gelmezse sonsuza kadar dönmez.
  useEffect(() => {
    if (state !== 'loading') return undefined;
    const timer = setTimeout(() => setState('failed'), SLOW);
    return () => clearTimeout(timer);
  }, [state, attempt]);

  function hear({ nativeEvent }: WebViewMessageEvent) {
    let message: { type?: string; value?: number };
    try { message = JSON.parse(nativeEvent.data) as typeof message; } catch { return; }
    if (message.type === 'error') setState('failed');
    if (message.type === 'progress' && typeof message.value === 'number') {
      Animated.timing(progress, { toValue: Math.min(1, Math.max(0.04, message.value)), duration: 240, useNativeDriver: true }).start();
    }
    if (message.type === 'ready') {
      setState('ready');
      haptics.light();
      Animated.timing(cover, { toValue: 0, duration: reduce ? 0 : 420, useNativeDriver: true }).start();
    }
  }

  const shownTitle = model.title ?? site.name;
  return <View style={styles.page}>
    <PinnedStatusBar style="light" />
    <View style={[styles.head, { paddingTop: top + 8 }]}>
      <View style={styles.headCopy}>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>{tx(site.name)}</Text>
        <Text style={styles.sub} numberOfLines={1}>{[shownTitle === site.name ? '' : tx(shownTitle), model.kind === 'scan' ? t('Gerçek tarama') : t('3D çizim')].filter(Boolean).join(' · ')}</Text>
      </View>
      {state === 'ready' ? <TravelIconButton dark icon="refresh-outline" label={t('Başlangıç görünümüne dön')}
        onPress={() => { haptics.selection(); web.current?.injectJavaScript('goHome();true;'); }} /> : null}
      <TravelIconButton dark icon="close" label={t('Kapat')} onPress={() => { haptics.selection(); onClose(); }} />
    </View>

    <View style={styles.stage}>
      <WebView<object> key={model.uid + attempt} ref={web} source={source} originWhitelist={['*']} style={styles.web}
        onMessage={hear} onError={() => setState('failed')} onContentProcessDidTerminate={() => setState('failed')} onRenderProcessGone={() => setState('failed')}
        javaScriptEnabled incognito allowsInlineMediaPlayback scrollEnabled={false} bounces={false} overScrollMode="never"
        // Görüntüleyicideki bağlantılar (yazar, model sayfası) tarayıcıda açılır; bu pencere başka siteye gitmez.
        onOpenWindow={({ nativeEvent }) => openWebUrl(nativeEvent.targetUrl)}
        onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
          if (isTopFrame === false || url === 'about:blank' || url === PAGE) return true;
          openWebUrl(url);
          return false;
        }} />
      <Animated.View pointerEvents={state === 'ready' ? 'none' : 'auto'} style={[styles.cover, { opacity: cover }]}>
        <Image source={modelPreview(model.uid)} style={styles.coverImage} resizeMode="cover" blurRadius={state === 'failed' ? 10 : 3} accessible={false} />
        <LinearGradient colors={['#0E121833', '#0E1218E6']} style={StyleSheet.absoluteFill} />
        {state === 'failed' ? <View style={styles.notice}>
          <Ionicons name="cloud-offline-outline" size={30} color={pin('#FFFFFF')} />
          <Text style={styles.noticeTitle}>{t('Model açılamadı')}</Text>
          <Text style={styles.noticeText}>{t('3D modeller internetten yüklenir. Bağlantını denetleyip yeniden dene.')}</Text>
          <TravelButton title={t('Yeniden dene')} icon="refresh-outline" onPress={() => restart(index)} style={styles.retry} />
        </View> : <View style={styles.notice} accessibilityLiveRegion="polite">
          <Text style={styles.noticeTitle}>{t('3D model yükleniyor')}</Text>
          <View style={styles.track}><Animated.View style={[styles.fill, { transform: [{ scaleX: progress }] }]} /></View>
          <Text style={styles.noticeText}>{t('Bir parmakla çevir, iki parmakla yaklaş.')}</Text>
        </View>}
      </Animated.View>
    </View>

    <View style={[styles.foot, { paddingBottom: Math.max(bottom, 12) + 4 }]}>
      {site.models.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>
        {site.models.map((item, order) => {
          const selected = order === index;
          return <Pressable key={item.uid} accessibilityRole="button" accessibilityLabel={tx(item.title ?? site.name)} accessibilityState={{ selected }}
            onPress={() => { if (!selected) { haptics.selection(); restart(order); } }} style={[styles.choice, selected && styles.choiceOn]}>
            <Image source={modelPreview(item.uid)} style={styles.choiceImage} accessible={false} />
            <Text style={styles.choiceText} numberOfLines={2}>{tx(item.title ?? site.name)}</Text>
          </Pressable>;
        })}
      </ScrollView> : null}
      <Pressable accessibilityRole="link" accessibilityHint={t('Tarayıcıda açılır')} onPress={() => openWebUrl(modelPage(model.uid))} style={styles.credit}>
        <Text style={styles.creditText} numberOfLines={2}>{t('Model: {author}', { author: model.author })} · {model.license} 4.0 · Sketchfab</Text>
        <Ionicons name="open-outline" size={13} color={pin('#A9B4C4')} />
      </Pressable>
    </View>
  </View>;
}

const ink = pin('#FFFFFF');
const soft = pin('#B7C1CF');
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: pin('#0E1218') },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingBottom: 12 },
  headCopy: { flex: 1, minWidth: 0 },
  title: { color: ink, fontFamily: fonts.serifBold, fontSize: 23, lineHeight: 29 },
  sub: { color: soft, fontSize: 14, lineHeight: 19, marginTop: 1 },
  stage: { flex: 1, overflow: 'hidden', borderRadius: 26, borderCurve: 'continuous', marginHorizontal: 8, backgroundColor: pin('#171C24') },
  web: { flex: 1, backgroundColor: pin('#0E1218') },
  cover: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, justifyContent: 'flex-end' },
  coverImage: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, width: 'auto', height: 'auto' },
  notice: { alignItems: 'center', gap: 10, paddingHorizontal: 28, paddingBottom: 38 },
  noticeTitle: { color: ink, fontSize: 18, lineHeight: 24, fontWeight: '700', textAlign: 'center' },
  noticeText: { color: pin('#D5DCE6'), fontSize: 14, lineHeight: 20, textAlign: 'center', maxWidth: 320 },
  track: { width: 190, height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: pin('#FFFFFF33') },
  fill: { width: '100%', height: '100%', borderRadius: 3, backgroundColor: ink, transformOrigin: 'left' },
  retry: { marginTop: 6, minWidth: 190 },
  foot: { paddingTop: 12, gap: 8 },
  choices: { gap: 10, paddingHorizontal: 16 },
  choice: { width: 128, borderRadius: 16, borderCurve: 'continuous', padding: 4, borderWidth: 2, borderColor: pin('#FFFFFF1F'), backgroundColor: pin('#1A212B') },
  choiceOn: { borderColor: pin('#4C9BFF'), backgroundColor: pin('#22344B') },
  choiceImage: { width: 116, height: 64, borderRadius: 11 },
  choiceText: { color: ink, fontSize: 12.5, lineHeight: 16, fontWeight: '600', paddingHorizontal: 5, paddingVertical: 6 },
  credit: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 24 },
  creditText: { color: pin('#A9B4C4'), fontSize: 12.5, lineHeight: 17, textAlign: 'center', flexShrink: 1 },
});
