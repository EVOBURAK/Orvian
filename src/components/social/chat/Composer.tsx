import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Animated, I18nManager, Linking, PanResponder, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '../../../services/appAlert';
import { t, tn } from '../../../i18n';
import { haptics } from '../../../services/haptics';
import { messageMaxLength } from '../../../services/social/messages';
import { freeVoiceMs } from '../../../data/plus';
import { hasFreeLimits, openPlus } from '../../../services/plusGate';
import { canRecordVoice, microphoneAllowed, startVoiceRecording, stopVoice, voiceMaxMs, voiceTime } from '../../../services/social/voice';
import type { VoiceDraft, VoiceRecording } from '../../../services/social/voice';
import { ButtonMaterial } from '../../Glass';
import { TravelMaterial } from '../../TravelUI';
import { chat, ChatIcon, parts } from './ChatParts';
import { VoiceMessage } from './VoiceMessage';

/** Kayıt: 'hold' parmak basılı, 'locked' eller serbest, 'draft' durduruldu ve dinlenip gönderilebilir. */
type Mode = 'idle' | 'starting' | 'hold' | 'locked' | 'draft';
const CANCEL_AT = 96;
const LOCK_AT = 70;
/** İptal için gönder düğmesinden yazı alanına doğru kaydırılır: Arapçada sağa. */
const forward = I18nManager.isRTL ? -1 : 1;

/**
 * Yazı alanı. Yazı varken sağdaki düğme gönderir; yokken mikrofondur: basılı tut konuş, bırakınca gider · sola kaydır iptal ·
 * yukarı kaydır ya da kısa dokun, eller serbest kaydet. Yazılan metin burada durur: her harfte mesaj listesi yeniden çizilmez.
 */
export function Composer({ ready, canCompose, busy, initial, photos, replying, editing, adding, active, onDraft, onSend, onVoice, onAdd, onNotice }: {
  ready: boolean; canCompose: boolean; busy: boolean; /** Bu sohbette yarım kalan taslak. */ initial: string; photos: number; replying?: string; editing?: { id: string; text: string };
  adding: boolean; active: boolean; onDraft: (text: string) => void; onSend: (text: string) => void; onVoice: (voice: VoiceDraft) => void; onAdd: () => void; onNotice: (text: string | undefined) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const written = useRef(draft);
  function write(text: string) { written.current = text; setDraft(text); if (!editing) onDraft(text); }
  // Düzenleme sürerken yarım kalan taslak kenarda bekler, bitince geri gelir.
  const aside = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (editing) { aside.current ??= written.current; written.current = editing.text; setDraft(editing.text); input.current?.focus(); return; }
    if (aside.current === undefined) return;
    written.current = aside.current;
    setDraft(aside.current);
    aside.current = undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);
  const canSend = canCompose && !busy && (editing ? Boolean(draft.trim()) && draft.trim() !== editing.text : Boolean(draft.trim() || photos));
  function submit() {
    if (!canSend) return;
    onSend(draft.trim());
    if (!editing) { written.current = ''; setDraft(''); }
  }
  const [mode, setMode] = useState<Mode>('idle');
  const now = useRef<Mode>('idle');
  const go = (next: Mode) => { now.current = next; setMode(next); };
  const recording = useRef<VoiceRecording | undefined>(undefined);
  /** Kayıt açılırken gelen karar: parmak kalktı (kilitle) ya da vazgeçildi. */
  const early = useRef<'lock' | 'cancel' | undefined>(undefined);
  const [voice, setVoice] = useState<VoiceDraft>();
  const [slide] = useState(() => new Animated.Value(0));
  const [grow] = useState(() => new Animated.Value(0));
  const writing = Boolean(draft.trim() || photos || editing);
  // Yanıt seçilince klavye açılır: hemen yazılabilsin.
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => { if (replying && now.current === 'idle') input.current?.focus(); }, [replying]);

  useEffect(() => {
    Animated.spring(grow, { toValue: mode === 'hold' ? 1 : 0, damping: 15, stiffness: 260, mass: 0.7, useNativeDriver: true }).start();
    if (mode !== 'hold') slide.setValue(0);
  }, [grow, mode, slide]);

  async function begin() {
    if (now.current !== 'idle' || !canCompose) return;
    onNotice(undefined);
    if (!canRecordVoice) { onNotice(t('Sesli mesaj kaydetmek için Orvian’ın yeni sürümünü kur. Gelen sesleri şimdi de dinleyebilirsin.')); return; }
    early.current = undefined;
    go('starting');
    try {
      const microphone = await microphoneAllowed(true);
      if (!microphone.granted) {
        go('idle');
        if (!microphone.canAskAgain) Alert.alert(t('Mikrofon kapalı'), t('Sesli mesaj için telefonun ayarlarından Orvian’a mikrofon izni ver.'), [
          { text: t('Vazgeç'), style: 'cancel' }, { text: t('Ayarları aç'), onPress: () => { void Linking.openSettings(); } },
        ]);
        return;
      }
      // İzin penceresi parmağı düğmeden kopardı: kayıt bir sonraki dokunuşta başlar.
      if (microphone.asked) { go('idle'); onNotice(t('Mikrofon hazır. Basılı tut, konuş, bırakınca gitsin.')); return; }
      const started = await startVoiceRecording();
      if (early.current === 'cancel') { await started.cancel(); go('idle'); return; }
      recording.current = started;
      haptics.medium();
      go(early.current === 'lock' ? 'locked' : 'hold');
    } catch {
      go('idle');
      onNotice(t('Kayıt başlatılamadı. Tekrar dene.'));
    }
  }
  async function finish(send: boolean) {
    const running = recording.current;
    recording.current = undefined;
    if (!running) return;
    const result = await running.finish();
    if (!result) { go('idle'); onNotice(t('Kayıt çok kısa. Basılı tutup konuş.')); return; }
    if (send) { go('idle'); onVoice(result); return; }
    setVoice(result);
    go('draft');
  }
  function cancel() {
    if (now.current === 'starting') early.current = 'cancel';
    const running = recording.current;
    recording.current = undefined;
    void running?.cancel();
    if (now.current === 'draft') stopVoice();
    setVoice(undefined);
    haptics.warning();
    if (now.current !== 'starting') go('idle');
  }
  function sendDraft() {
    if (!voice) return;
    stopVoice();
    setVoice(undefined);
    go('idle');
    onVoice(voice);
  }
  /** Düğmenin tek dokunuşluk işi (ekran okuyucu da bunu çağırır). */
  function press() {
    if (now.current === 'locked') void finish(true);
    else if (now.current === 'draft') sendDraft();
    else if (writing) submit();
    else if (canRecordVoice && now.current === 'idle') { void begin(); early.current = 'lock'; }
  }

  // Uygulama arka plana geçerse kayıt durur ve taslak olarak bekler; sohbet kapanırsa silinir.
  useEffect(() => {
    if (active) return;
    if (now.current === 'starting') early.current = 'cancel';
    else if (recording.current) void finish(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  useEffect(() => () => { early.current = 'cancel'; void recording.current?.cancel(); recording.current = undefined; }, []);

  const latest = useRef({ begin, finish, cancel, press, writing, canCompose });
  latest.current = { begin, finish, cancel, press, writing, canCompose };
  const [pan] = useState(() => {
    let since = 0;
    let holding = false;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        since = Date.now();
        holding = canRecordVoice && now.current === 'idle' && !latest.current.writing;
        if (holding) void latest.current.begin();
      },
      onPanResponderMove: (_event, move) => {
        if (!holding || now.current !== 'hold') return;
        const x = move.dx * forward;
        slide.setValue(Math.max(-CANCEL_AT, Math.min(0, x)));
        if (x < -CANCEL_AT) { holding = false; latest.current.cancel(); }
        else if (move.dy < -LOCK_AT) { holding = false; haptics.light(); go('locked'); }
      },
      onPanResponderRelease: () => {
        if (!holding) { if (Date.now() - since < 900) latest.current.press(); return; }
        holding = false;
        if (now.current === 'starting') early.current = 'lock';
        else if (now.current === 'hold') { if (Date.now() - since < 450) go('locked'); else void latest.current.finish(true); }
      },
      onPanResponderTerminate: () => {
        if (!holding) return;
        holding = false;
        if (now.current === 'starting') early.current = 'lock';
        else if (now.current === 'hold') go('locked');
      },
    });
  });

  const recordingNow = mode === 'hold' || mode === 'locked';
  // Kayıt yapamayan sürümde mikrofon yerine gönder düğmesi durur.
  const sends = writing || !canRecordVoice || mode === 'locked' || mode === 'draft';
  const enabled = mode !== 'idle' ? true : sends ? canSend : canCompose;
  return <View style={styles.composer}>
    {mode === 'locked' || mode === 'draft' ? <ChatIcon icon="trash-outline" label={t('Kaydı sil')} onPress={cancel} />
      : mode === 'hold' ? null
      : <ChatIcon icon={busy ? 'hourglass-outline' : adding ? 'close' : 'add'} label={adding ? t('Kapat') : t('Fotoğraf ya da yer ekle')} selected={adding} onPress={onAdd} disabled={!canCompose || busy || Boolean(editing)} />}
    <View style={styles.capsule}>
      <TravelMaterial radius={23} floating />
      <TextInput ref={input} accessibilityLabel={photos ? t('Fotoğraf açıklaması') : t('Mesaj')} placeholder={photos ? t('Açıklama yaz') : t('Mesaj yaz')} placeholderTextColor={chat.muted}
        multiline maxLength={messageMaxLength} value={draft} editable={ready && (mode === 'idle' || mode === 'starting')} onChangeText={write}
        style={[styles.input, (recordingNow || mode === 'draft') && styles.hidden]} />
      {recordingNow ? <RecordingStrip recording={recording.current} locked={mode === 'locked'} slide={slide} onStop={() => { void finish(false); }} /> : null}
      {mode === 'draft' && voice ? <View style={[styles.strip, styles.draftStrip]}><VoiceMessage track={{ id: voice.uri, ms: voice.ms, load: async () => voice.uri }} wave={voice.wave} /></View> : null}
    </View>
    <View>
      {mode === 'hold' ? <Animated.View pointerEvents="none" style={[styles.lock, { opacity: grow }]}>
        <TravelMaterial radius={20} floating />
        <Ionicons name="lock-closed" size={17} color={chat.accent} />
        <Ionicons name="chevron-up" size={15} color={chat.muted} />
      </Animated.View> : null}
      <Animated.View {...pan.panHandlers} accessible accessibilityRole="button" accessibilityState={{ disabled: !enabled }}
        accessibilityLabel={editing ? t('Düzenlemeyi kaydet') : sends ? t('Mesajı gönder') : t('Sesli mesaj kaydet')} accessibilityHint={sends ? undefined : t('Basılı tut ve konuş; bırakınca gider.')}
        accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={press} onAccessibilityTap={press}
        style={[styles.main, { transform: [{ translateX: Animated.multiply(slide, 0.6 * forward) }, { scale: grow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.42] }) }] }]}>
        <ButtonMaterial radius={23} live={enabled} style={enabled ? undefined : parts.faint} />
        <Ionicons name={editing ? 'checkmark' : sends ? 'arrow-up' : 'mic'} size={sends ? 24 : 22} color="#FFFFFF" />
      </Animated.View>
    </View>
  </View>;
}

const LIVE = 30;
/** Kayıt sürerken: kırmızı nokta, süre, akan dalga; basılıyken "iptal için kaydır", kilitliyken durdur düğmesi. */
function RecordingStrip({ recording, locked, slide, onStop }: { recording?: VoiceRecording; locked: boolean; slide: Animated.Value; onStop: () => void }) {
  const [{ ms, levels }, set] = useState<{ ms: number; levels: number[] }>({ ms: 0, levels: [] });
  const longest = hasFreeLimits() ? freeVoiceMs : voiceMaxMs;
  const stop = useRef(onStop);
  stop.current = onStop;
  useEffect(() => {
    if (!recording) return undefined;
    const timer = setInterval(() => {
      const state = recording.read();
      set((current) => ({ ms: state.ms, levels: [...current.levels.slice(1 - LIVE), state.level] }));
      if (state.ms >= longest) { clearInterval(timer); stop.current(); if (longest < voiceMaxMs) openPlus('voice'); }
    }, 90);
    return () => clearInterval(timer);
  }, [longest, recording]);
  const left = longest - ms;
  return <View style={styles.strip} accessibilityLabel={t('Kaydediliyor') + ', ' + voiceTime(ms)}>
    <View style={styles.dot} />
    <Text style={[styles.time, left < 10_000 && styles.timeEnding]}>{left < 10_000 ? tn('{n} sn kaldı', Math.max(0, Math.ceil(left / 1000))) : voiceTime(ms)}</Text>
    {locked ? <>
      <View style={styles.live}>{levels.map((level, index) => <View key={index} style={[styles.liveBar, { height: 3 + level * 22 }]} />)}</View>
      <Ionicons accessibilityRole="button" accessibilityLabel={t('Kaydı durdur ve dinle')} name="stop-circle" size={30} color={chat.danger} suppressHighlighting onPress={onStop} />
    </> : <Animated.View style={[styles.hint, { opacity: slide.interpolate({ inputRange: [-CANCEL_AT, 0], outputRange: [0.15, 1] }), transform: [{ translateX: Animated.multiply(slide, 0.5 * forward) }] }]}>
      <Ionicons name="chevron-back" size={15} color={chat.muted} />
      <Text style={styles.hintText} numberOfLines={1}>{t('İptal için kaydır')}</Text>
    </Animated.View>}
  </View>;
}

const styles = StyleSheet.create({
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 9 },
  capsule: { flex: 1, minWidth: 0, minHeight: 46, justifyContent: 'center', borderRadius: 23, borderCurve: 'continuous', boxShadow: '0px 4px 16px #2E23401A' },
  input: { minHeight: 46, maxHeight: 115, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 11, color: chat.ink, fontSize: 16 },
  hidden: { opacity: 0, maxHeight: 46 },
  main: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  lock: { position: 'absolute', bottom: 74, alignSelf: 'center', width: 40, paddingVertical: 10, borderRadius: 20, alignItems: 'center', gap: 6 },
  strip: { position: 'absolute', start: 0, end: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 9, paddingStart: 16, paddingEnd: 9 },
  draftStrip: { paddingStart: 5, position: 'relative', paddingVertical: 4, marginTop: -46 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#DB3340' },
  time: { color: chat.ink, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'], minWidth: 40 },
  timeEnding: { color: chat.danger },
  live: { flex: 1, height: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2, overflow: 'hidden' },
  liveBar: { width: 3, borderRadius: 1.5, backgroundColor: '#8C73D6' },
  hint: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  hintText: { flexShrink: 1, color: chat.muted, fontSize: 14 },
});
