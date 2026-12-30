import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useMemo, useState } from 'react';
import { Clipboard, StyleSheet, Text, View } from 'react-native';
import { t, tx } from '../../i18n';
import type { IconName } from '../../icons';
import { Alert } from '../../services/appAlert';
import { readAloud, useReadingAloud } from '../../services/assistantVoice';
import { haptics } from '../../services/haptics';
import { spotArea, type Spot } from '../../services/placeNames';
import { decodeWave, voiceTime } from '../../services/social/voice';
import { AnswerReport } from '../AiConsent';
import { OrvianAvatar } from '../OrvianAvatar';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { TypingBubble } from '../social/chat/ChatParts';
import { VoiceMessage } from '../social/chat/VoiceMessage';
import { FlowingAnswer, RichText } from './RichAnswer';
import { PlaceRows, type PlaceActions } from './PlaceRows';
import { ResultCard, type ResultActions } from './ResultCard';
import { plainAnswer } from './richText';
import type { ChatMessage, VoiceNote } from './chatStore';
import { tone } from './tone';
import type { Phase } from './useAssistantChat';

/** Geçmişten açılan sesli sorunun kaydı yoktur: dalga ve süre kalır, çalma düğmesi olmaz. */
function PastVoice({ voice }: { voice: VoiceNote }) {
  const bars = useMemo(() => decodeWave(voice.wave), [voice.wave]);
  return <View style={styles.past} accessible accessibilityLabel={t('Sesli mesaj') + ', ' + voiceTime(voice.ms)}>
    <Ionicons name="mic" size={18} color={tone.onMine} />
    <View style={styles.bars}>{bars.map((level, index) => <View key={index} style={[styles.bar, { height: 3 + level * 19 }]} />)}</View>
    <Text style={styles.pastTime}>{voiceTime(voice.ms)}</Text>
  </View>;
}

export const QuestionBubble = memo(function QuestionBubble({ message, transcribing }: { message: Partial<ChatMessage> & { id: string }; transcribing: boolean }) {
  const { voice, text } = message;
  const uri = voice?.uri;
  return <View style={styles.question}>
    {voice ? uri ? <VoiceMessage light wave={voice.wave} track={{ id: message.id, ms: voice.ms, load: async () => uri }} /> : <PastVoice voice={voice} /> : null}
    {text ? <Text selectable accessibilityLabel={t('Senin sorun') + ': ' + text} style={[styles.questionText, voice && styles.transcript]}>{text}</Text>
      : transcribing ? <Text accessibilityLiveRegion="polite" style={[styles.questionText, styles.transcript, styles.waiting]}>{t('Yazıya çevriliyor…')}</Text> : null}
  </View>;
});

function Tool({ icon, label, onPress, selected }: { icon: IconName; label: string; onPress: () => void; selected?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress} style={styles.tool}>
    <Ionicons name={icon} size={18} color={selected ? tone.accent : tone.muted} />
  </Pressable>;
}

function AnswerTools({ id, question, text, onAgain }: { id: string; question: string; text: string; onAgain?: () => void }) {
  const reading = useReadingAloud(id);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1_600);
    return () => clearTimeout(timer);
  }, [copied]);
  const plain = useMemo(() => plainAnswer(text), [text]);
  return <View style={styles.tools}>
    <Tool icon={copied ? 'checkmark' : 'copy-outline'} label={copied ? t('Kopyalandı') : t('Kopyala')} onPress={() => { Clipboard.setString(plain); haptics.success(); setCopied(true); }} />
    <Tool icon={reading ? 'stop-circle-outline' : 'volume-high-outline'} selected={reading} label={reading ? t('Durdur') : t('Sesli oku')}
      onPress={() => { haptics.selection(); void readAloud(id, plainAnswer(text, true), () => Alert.alert(t('Sesli okunamadı'), t('Telefonunda bu dilin sesi yüklü olmayabilir.'))); }} />
    {onAgain ? <Tool icon="refresh-outline" label={t('Yeniden sor')} onPress={onAgain} /> : null}
    <View style={styles.report}><AnswerReport question={question} answer={plain} /></View>
  </View>;
}

const phases: Record<Phase, string> = { voice: 'Yazıya çevriliyor…', calc: 'Hesaplanıyor…', think: 'Orvian düşünüyor…', write: 'Yazıyor…' };
const spotLabel = (spot: Spot) => [tx(spot.name), spot.kind === 'il' ? '' : spotArea(spot)].filter(Boolean).join(' · ');

/**
 * Orvian'ın yanıtı. `phase` doluysa yanıt hazırlanıyor: metin gelene kadar üç nokta zıplar, sonra yazı akar. Kopyala, devam
 * soruları ve yer satırları yazı bitince gelir; akan metnin altında zıplamasınlar.
 */
export const AnswerBubble = memo(function AnswerBubble({ message, question, phase, animate, last, active, compact, onSuggest, onOther, onAgain, places, results }: {
  message: Partial<ChatMessage> & { id: string }; question: string; phase?: Phase; animate: boolean; last: boolean; active: boolean; compact?: boolean;
  onSuggest: (text: string) => void; onAgain: () => void; onOther?: (spot: Spot) => void; places?: PlaceActions; results?: ResultActions;
}) {
  const reduce = useReduceMotion();
  const { id, text = '', about, result, request, others, suggestions, topics, spots } = message;
  const [written, setWritten] = useState(!animate);
  const ended = (written || !animate) && !phase;
  const rows = useMemo(() => [...(topics ?? []), ...(spots ?? [])], [topics, spots]);
  return <View style={styles.answer}>
    {compact ? null : <OrvianAvatar size={32} active={active} pose={phase ? 'thinking' : last ? 'wink' : 'idle'} />}
    <View style={styles.column}>
      {text ? <View style={[styles.bubble, compact && styles.bubbleCompact]}>
        {about ? <View style={styles.about}><Ionicons name="location" size={12} color={tone.accent} /><Text style={styles.aboutText} numberOfLines={1}>{about}</Text></View> : null}
        {animate ? <FlowingAnswer text={text} writing={phase !== undefined} onDone={() => setWritten(true)} /> : <RichText text={text} />}
        {ended && message.cut ? <Text style={styles.cut}>{t('Yanıt yarım kaldı.')}</Text> : null}
      </View> : phase ? <View style={styles.typing}>
        <TypingBubble reduceMotion={reduce} />
        <Text accessibilityLiveRegion="polite" style={styles.phase}>{t(phases[phase])}</Text>
      </View> : null}
      {result && request && results ? <ResultCard request={request} result={result} calculating={phase === 'calc'} last={last} actions={results} /> : null}
      {ended && text ? <>
        {others?.length && last && onOther ? <View style={styles.group}>
          {topics?.length ? <Text style={styles.label}>{t('Şunu mu demek istedin?')}</Text> : null}
          <View style={styles.chips}>{others.map((spot) => <Pressable key={spot.key} accessibilityRole="button" onPress={() => onOther(spot)} style={styles.chip}>
            <Text style={styles.chipText}>{spotLabel(spot)}</Text></Pressable>)}</View>
        </View> : null}
        {rows.length && places ? <PlaceRows spots={rows} actions={places} /> : null}
        <AnswerTools id={id} question={question} text={text} onAgain={last && question ? onAgain : undefined} />
        {last && suggestions?.length ? <View style={styles.group}>{suggestions.map((item) => <Pressable key={item} accessibilityRole="button" onPress={() => onSuggest(item)} style={[styles.chip, styles.suggestion]}>
          <Text style={[styles.chipText, styles.flex]}>{item}</Text>
          <Ionicons name="arrow-forward" size={15} color={tone.accent} />
        </Pressable>)}</View> : null}
      </> : null}
    </View>
  </View>;
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  question: { alignSelf: 'flex-end', maxWidth: '86%', paddingHorizontal: 15, paddingVertical: 10, borderRadius: 22, borderBottomEndRadius: 7, borderCurve: 'continuous', backgroundColor: tone.mine },
  questionText: { color: tone.onMine, fontSize: 16, lineHeight: 22 },
  transcript: { marginTop: 7, fontSize: 15, lineHeight: 21 },
  waiting: { opacity: 0.8 },
  past: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 9 },
  bars: { height: 24, flexDirection: 'row', alignItems: 'center', gap: 1.6 },
  bar: { width: 2.5, borderRadius: 1.25, backgroundColor: '#FFFFFFB8' },
  pastTime: { color: '#FFFFFFD9', fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  answer: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  column: { flex: 1, minWidth: 0, gap: 9 },
  bubble: { alignSelf: 'flex-start', maxWidth: '100%', paddingHorizontal: 15, paddingVertical: 12, gap: 7, borderRadius: 22, borderTopStartRadius: 7, borderCurve: 'continuous', backgroundColor: tone.card, borderWidth: 1, borderColor: tone.line },
  bubbleCompact: { alignSelf: 'stretch' },
  about: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 11, backgroundColor: tone.soft },
  aboutText: { flexShrink: 1, color: tone.accent, fontSize: 12.5, lineHeight: 17, fontWeight: '700' },
  cut: { color: tone.muted, fontSize: 13, lineHeight: 18, fontStyle: 'italic' },
  typing: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10 },
  phase: { flexShrink: 1, marginBottom: 10, color: tone.muted, fontSize: 13.5, lineHeight: 18, fontWeight: '600' },
  group: { gap: 7 },
  label: { color: tone.muted, fontSize: 13, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, justifyContent: 'center', borderRadius: 20, borderCurve: 'continuous', borderWidth: 1, borderColor: '#D9CBF3', backgroundColor: '#FBF9FF' },
  chipText: { color: tone.accent, fontSize: 14.5, lineHeight: 20, fontWeight: '600' },
  suggestion: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  tools: { flexDirection: 'row', alignItems: 'center', marginTop: -4, marginStart: -8 },
  tool: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  report: { marginStart: 8 },
});
