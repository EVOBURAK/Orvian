import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Animated, Keyboard, Linking, PanResponder, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { t } from '../../i18n';
import { Alert } from '../../services/appAlert';
import { useAppForeground } from '../../services/appForeground';
import { questionMaxMs, stopReading } from '../../services/assistantVoice';
import { haptics } from '../../services/haptics';
import { canRecordVoice, microphoneAllowed, startVoiceRecording, voiceTime } from '../../services/social/voice';
import type { VoiceDraft, VoiceRecording } from '../../services/social/voice';
import { ButtonMaterial } from '../Glass';
import { Pressable } from '../Pressable';
import { TravelMaterial } from '../TravelUI';
import { tone } from './tone';

/** Kayıt: 'hold' parmak basılı, 'locked' eller serbest. */
type Mode = 'idle' | 'starting' | 'hold' | 'locked';
const CANCEL_AT = 96;
const LOCK_AT = 70;
/** Yazılan sorunun sınırı; yayındaki eski sunucu da bunu kabul eder. */
const MAX_QUESTION = 400;

/**
 * Soru kutusu. Yazı varken düğme gönderir, yanıt yazılırken durdurur, yokken mikrofondur: basılı tut, konuş, bırakınca gider;
 * kısa dokununca eller serbest kaydeder. Kayıt yapamayan sürümde mikrofon kalır, klavyedeki dikteyi anlatır.
 */
export function AssistantComposer({ draft, placeholder, busy, compact, onDraft, onSend, onStop, onVoice, beforeRecording, onNote }: {
  draft: string; placeholder: string; busy: boolean; /** Yer kartındaki küçük sürüm. */ compact?: boolean;
  onDraft: (text: string) => void; onSend: (text: string) => void; onStop: () => void; onVoice: (voice: VoiceDraft) => void;
  beforeRecording: () => Promise<boolean | 'asked'>; onNote: (text: string | undefined) => void;
}) {
  const [mode, setMode] = useState<Mode>('idle');
  const now = useRef<Mode>('idle');
  const go = (next: Mode) => { now.current = next; setMode(next); };
  const recording = useRef<VoiceRecording | undefined>(undefined);
  /** Kayıt açılırken gelen karar: parmak kalktı (kilitle) ya da vazgeçildi. */
  const early = useRef<'lock' | 'cancel' | undefined>(undefined);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [slide] = useState(() => new Animated.Value(0));
  const [grow] = useState(() => new Animated.Value(0));
  const foreground = useAppForeground();
  const writing = Boolean(draft.trim());

  useEffect(() => {
    Animated.spring(grow, { toValue: mode === 'hold' ? 1 : 0, damping: 15, stiffness: 260, mass: 0.7, useNativeDriver: true }).start();
    if (mode !== 'hold') slide.setValue(0);
  }, [grow, mode, slide]);

  // Yer kartı Android'de kendi penceresinde açılır ve klavye açılınca küçülmez: kutu klavyenin üstüne kalkar.
  const place = useRef<ComponentRef<typeof View>>(null);
  const keyboardTop = useRef<number | undefined>(undefined);
  const [lift] = useState(() => new Animated.Value(0));
  const [lifted, setLifted] = useState(false);
  const [rise] = useState(() => () => {
    const top = keyboardTop.current;
    if (top === undefined) return;
    place.current?.measureInWindow((_x, y, _width, height) => {
      const over = y + height + 12 - top;
      if (keyboardTop.current !== top || over <= 0) return;
      setLifted(true);
      Animated.timing(lift, { toValue: -over, duration: 160, useNativeDriver: true }).start();
    });
  });
  useEffect(() => {
    if (!compact || Platform.OS !== 'android') return undefined;
    const shown = Keyboard.addListener('keyboardDidShow', (event) => { if (input.current?.isFocused()) { keyboardTop.current = event.endCoordinates.screenY; rise(); } });
    const hidden = Keyboard.addListener('keyboardDidHide', () => { keyboardTop.current = undefined; setLifted(false); lift.stopAnimation(); lift.setValue(0); });
    return () => { shown.remove(); hidden.remove(); };
  }, [compact, lift, rise]);

  async function begin() {
    if (now.current !== 'idle' || busy) return;
    onNote(undefined);
    if (!canRecordVoice) {
      onNote(t('Bu sürümde ses kaydı yok. Klavyendeki mikrofona dokunup konuşursan sorun buraya yazılır.'));
      input.current?.focus();
      return;
    }
    early.current = undefined;
    go('starting');
    try {
      const allowed = await beforeRecording();
      if (!allowed) { go('idle'); return; }
      const microphone = await microphoneAllowed(true);
      if (!microphone.granted) {
        go('idle');
        if (!microphone.canAskAgain) Alert.alert(t('Mikrofon kapalı'), t('Sesli soru için telefonun ayarlarından Orvian’a mikrofon izni ver.'), [
          { text: t('Vazgeç'), style: 'cancel' }, { text: t('Ayarları aç'), onPress: () => { void Linking.openSettings(); } },
        ]);
        return;
      }
      // Araya giren pencere parmağı düğmeden kopardı: kayıt bir sonraki dokunuşta başlar.
      if (microphone.asked || allowed === 'asked') { go('idle'); onNote(t('Mikrofon hazır. Basılı tut, konuş, bırakınca gitsin.')); return; }
      stopReading();
      const started = await startVoiceRecording();
      if (early.current === 'cancel') { await started.cancel(); go('idle'); return; }
      recording.current = started;
      haptics.medium();
      go(early.current === 'lock' ? 'locked' : 'hold');
    } catch {
      go('idle');
      onNote(t('Kayıt başlatılamadı. Tekrar dene.'));
    }
  }
  async function finish() {
    const running = recording.current;
    recording.current = undefined;
    if (!running) return;
    const voice = await running.finish();
    go('idle');
    if (!voice) { onNote(t('Kayıt çok kısa. Basılı tutup konuş.')); return; }
    haptics.light();
    onVoice(voice);
  }
  function drop() {
    if (now.current === 'starting') early.current = 'cancel';
    const running = recording.current;
    recording.current = undefined;
    void running?.cancel();
    haptics.warning();
    if (now.current !== 'starting') go('idle');
  }
  /** Düğmenin tek dokunuşluk işi (ekran okuyucu da bunu çağırır). */
  function press() {
    if (now.current === 'locked') void finish();
    else if (busy) onStop();
    else if (writing) onSend(draft);
    else if (now.current === 'idle') { void begin(); early.current = 'lock'; }
  }

  // Uygulama arka plana geçince kayıt sürmez; sayfa kapanınca da silinir.
  useEffect(() => { if (!foreground && recording.current) drop(); }, [foreground]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { early.current = 'cancel'; void recording.current?.cancel(); recording.current = undefined; }, []);

  const latest = useRef({ begin, finish, drop, press, writing, busy });
  latest.current = { begin, finish, drop, press, writing, busy };
  const [pan] = useState(() => {
    let since = 0;
    let holding = false;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        since = Date.now();
        holding = canRecordVoice && now.current === 'idle' && !latest.current.writing && !latest.current.busy;
        if (holding) void latest.current.begin();
      },
      onPanResponderMove: (_event, move) => {
        if (!holding || now.current !== 'hold') return;
        slide.setValue(Math.max(-CANCEL_AT, Math.min(0, move.dx)));
        if (move.dx < -CANCEL_AT) { holding = false; latest.current.drop(); }
        else if (move.dy < -LOCK_AT) { holding = false; haptics.light(); go('locked'); }
      },
      onPanResponderRelease: () => {
        if (!holding) { if (Date.now() - since < 900) latest.current.press(); return; }
        holding = false;
        if (now.current === 'starting') early.current = 'lock';
        else if (now.current === 'hold') { if (Date.now() - since < 450) go('locked'); else void latest.current.finish(); }
      },
      onPanResponderTerminate: () => {
        if (!holding) return;
        holding = false;
        if (now.current === 'starting') early.current = 'lock';
        else if (now.current === 'hold') go('locked');
      },
    });
  });

  const active = mode === 'hold' || mode === 'locked';
  const icon = busy ? 'stop' : writing || mode === 'locked' ? 'arrow-up' : 'mic';
  const label = busy ? t('Yanıtı durdur') : writing || mode === 'locked' ? t('Gönder') : t('Sesli sor');
  return <View ref={place} collapsable={false} style={lifted && styles.above} onLayout={rise}><Animated.View style={[lifted && styles.lifted, { transform: [{ translateY: lift }] }]}>
    {active ? <Text style={styles.privacy} accessibilityLiveRegion="polite">{t('Sesin yazıya çevrilmek için gönderilir, saklanmaz.')}</Text> : null}
    <View style={styles.row}>
      {mode === 'locked' ? <Pressable accessibilityRole="button" accessibilityLabel={t('Kaydı sil')} onPress={drop} style={styles.trash}>
        <Ionicons name="trash-outline" size={21} color={tone.accent} />
      </Pressable> : null}
      <View style={[styles.capsule, compact && styles.capsuleCompact]}>
        {compact ? null : <TravelMaterial radius={23} floating />}
        <TextInput ref={input} value={draft} onChangeText={onDraft} editable={!active} multiline maxLength={Math.max(MAX_QUESTION, draft.length)}
          accessibilityLabel={placeholder} placeholder={placeholder} placeholderTextColor={tone.faint}
          returnKeyType="send" submitBehavior="submit" onSubmitEditing={() => { if (!busy && writing) onSend(draft); }}
          style={[styles.input, active && styles.hidden]} />
        {active ? <RecordingStrip recording={recording.current} locked={mode === 'locked'} slide={slide} onEnd={() => { void finish(); }} /> : null}
      </View>
      <Animated.View {...pan.panHandlers} accessible accessibilityRole="button" accessibilityLabel={label}
        accessibilityHint={icon === 'mic' ? t('Basılı tut ve konuş; bırakınca gider.') : undefined}
        accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={press} onAccessibilityTap={press}
        style={[styles.main, { transform: [{ translateX: Animated.multiply(slide, 0.6) }, { scale: grow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.42] }) }] }]}>
        <ButtonMaterial radius={23} />
        <Ionicons name={icon} size={busy ? 19 : 23} color="#FFFFFF" />
      </Animated.View>
    </View>
  </Animated.View></View>;
}

const LIVE = 34;
/** Kayıt sürerken: kırmızı nokta, süre ve akan dalga; süre dolunca kendiliğinden gönderilir. */
function RecordingStrip({ recording, locked, slide, onEnd }: { recording?: VoiceRecording; locked: boolean; slide: Animated.Value; onEnd: () => void }) {
  const [{ ms, levels }, set] = useState<{ ms: number; levels: number[] }>({ ms: 0, levels: [] });
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (!recording) return undefined;
    const timer = setInterval(() => {
      const state = recording.read();
      set((current) => ({ ms: state.ms, levels: [...current.levels.slice(1 - LIVE), state.level] }));
      if (state.ms >= questionMaxMs) { clearInterval(timer); end.current(); }
    }, 90);
    return () => clearInterval(timer);
  }, [recording]);
  return <View style={styles.strip} accessibilityLabel={t('Kaydediliyor') + ', ' + voiceTime(ms)}>
    <View style={styles.dot} />
    <Text style={[styles.time, questionMaxMs - ms < 10_000 && styles.ending]}>{voiceTime(ms)}</Text>
    <View style={styles.live}>{levels.map((level, index) => <View key={index} style={[styles.bar, { height: 3 + level * 22 }]} />)}</View>
    {locked ? null : <Animated.View style={[styles.hint, { opacity: slide.interpolate({ inputRange: [-CANCEL_AT, 0], outputRange: [0.15, 1] }), transform: [{ translateX: Animated.multiply(slide, 0.5) }] }]}>
      <Ionicons name="chevron-back" size={14} color={tone.muted} />
      <Text style={styles.hintText} numberOfLines={1}>{t('İptal için kaydır')}</Text>
    </Animated.View>}
  </View>;
}

const styles = StyleSheet.create({
  above: { zIndex: 5 },
  lifted: { margin: -8, padding: 8, borderRadius: 31, borderCurve: 'continuous', backgroundColor: '#F5EEFF' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  privacy: { color: tone.muted, fontSize: 12.5, lineHeight: 17, textAlign: 'center', paddingBottom: 7 },
  capsule: { flex: 1, minWidth: 0, minHeight: 46, justifyContent: 'center', borderRadius: 23, borderCurve: 'continuous', boxShadow: '0px 4px 16px #2E23401A' },
  capsuleCompact: { backgroundColor: tone.card, borderWidth: 1, borderColor: tone.line, boxShadow: undefined },
  input: { minHeight: 46, maxHeight: 118, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 11, color: tone.ink, fontSize: 16 },
  hidden: { opacity: 0, maxHeight: 46 },
  main: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  trash: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: tone.line, backgroundColor: tone.card },
  strip: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 15 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#DB3340' },
  time: { minWidth: 38, color: tone.ink, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  ending: { color: tone.danger },
  live: { flex: 1, height: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2, overflow: 'hidden' },
  bar: { width: 3, borderRadius: 1.5, backgroundColor: '#8C73D6' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 1 },
  hintText: { flexShrink: 1, color: tone.muted, fontSize: 13 },
});
