import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSocial } from '../../context/SocialContext';
import type { Place } from '../../data/places';
import { t } from '../../i18n';
import { askAboutPlace, assistantError } from '../../services/assistant';
import type { AssistantTurn } from '../../services/assistant';
import { apiEnabled } from '../../services/social/api';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

/*
 * Yer kartında "Orvian'a sor" (21 Aralık 2026): yer hakkında kısa soru-cevap. Model sunucuda (Workers AI);
 * ayrıntı src/services/assistant.ts ve server/api/ai.js. Sohbet yalnız bu kart açıkken bellekte durur.
 * Sunucu adresi tanımlı değilse kart hiç görünmez; hesap bağlı değilse soru alanı yerine kısa bir not gösterilir.
 */

const SUGGESTIONS = ['Neden önemli?', 'Ne kadar zaman ayırmalıyım?', 'En iyi ne zaman gidilir?', 'Gitmeden bilmem gerekenler'];
const MAX_QUESTION = 400;

export function PlaceAssistant({ place, summary }: { place: Place; summary?: string }) {
  const { status } = useSocial();
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; question: string }>();
  const request = useRef<AbortController | null>(null);

  // Kart kapanınca ya da yer değişince yarım kalan istek iptal edilir.
  useEffect(() => () => request.current?.abort(), []);

  if (!apiEnabled) return null;
  const ready = status === 'ready';

  async function ask(text: string) {
    const question = text.trim().slice(0, MAX_QUESTION);
    if (!question || busy || !ready) return;
    const history = turns;
    setTurns([...history, { role: 'user', text: question }]);
    setDraft('');
    setError(undefined);
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const answer = await askAboutPlace(place, question, history, summary, controller.signal);
      if (!controller.signal.aborted) setTurns((current) => [...current, { role: 'assistant', text: answer }]);
    } catch (problem) {
      if (controller.signal.aborted) return;
      // Yanıtsız kalan soru sohbetten çıkar; "Tekrar dene" aynı soruyu yeniden sorar.
      setTurns(history);
      setError({ message: assistantError(problem), question });
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function clear() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setTurns([]);
    setError(undefined);
  }

  const canSend = ready && !busy && draft.trim().length > 0;

  return <View style={styles.card}>
    <View style={styles.header}>
      <View style={styles.badge}><Ionicons name="sparkles" size={16} color={travel.inverse} /></View>
      <View style={styles.headerText}>
        <Text accessibilityRole="header" style={styles.title}>{t("Orvian'a sor")}</Text>
        <Text style={styles.subtitle}>{t('Bu yer hakkında merak ettiğini sor.')}</Text>
      </View>
      {turns.length ? <Pressable accessibilityRole="button" accessibilityLabel={t('Sohbeti temizle')} onPress={clear} hitSlop={8}
        style={({ pressed }) => [styles.clear, pressed && styles.pressed]}>
        <Ionicons name="refresh" size={18} color={travel.muted} />
      </Pressable> : null}
    </View>

    {!ready ? <Text style={styles.note}>{status === 'connecting' ? t('Bağlanıyor…') : t('Asistanı kullanmak için Orvian hesabınla bağlan.')}</Text> : <>
      {turns.map((turn, index) => turn.role === 'user'
        ? <View key={index} style={styles.question} accessible accessibilityLabel={t('Senin sorun') + ': ' + turn.text}>
          <Text style={styles.questionText}>{turn.text}</Text>
        </View>
        : <View key={index} style={styles.answer} accessible accessibilityLabel={t('Orvian yanıtı') + ': ' + turn.text}>
          <Text selectable style={styles.answerText}>{turn.text}</Text>
        </View>)}

      {busy ? <View style={styles.thinking} accessibilityLiveRegion="polite">
        <ActivityIndicator size="small" color={travel.accent} />
        <Text style={styles.thinkingText}>{t('Düşünüyor…')}</Text>
      </View> : null}

      {error ? <View style={styles.errorRow} accessibilityLiveRegion="polite">
        <Text style={styles.errorText}>{error.message}</Text>
        <Pressable accessibilityRole="button" onPress={() => ask(error.question)} style={({ pressed }) => [styles.retry, pressed && styles.pressed]}>
          <Text style={styles.retryText}>{t('Tekrar dene')}</Text>
        </Pressable>
      </View> : null}

      {!turns.length && !busy ? <View style={styles.chips}>
        {SUGGESTIONS.map((item) => <Pressable key={item} accessibilityRole="button" onPress={() => ask(t(item))}
          style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
          <Text style={styles.chipText}>{t(item)}</Text>
        </Pressable>)}
      </View> : null}

      <View style={styles.inputRow}>
        <TextInput value={draft} onChangeText={setDraft} placeholder={t('Sorunu yaz…')} placeholderTextColor={travel.faint}
          maxLength={MAX_QUESTION} multiline style={styles.input} editable={!busy} accessibilityLabel={t('Sorunu yaz…')}
          returnKeyType="send" submitBehavior="submit" onSubmitEditing={() => ask(draft)} />
        <Pressable accessibilityRole="button" accessibilityLabel={t('Gönder')} accessibilityState={{ disabled: !canSend }} disabled={!canSend}
          onPress={() => ask(draft)} style={({ pressed }) => [styles.send, !canSend && styles.sendOff, pressed && styles.pressed]}>
          <Ionicons name="arrow-up" size={19} color={travel.inverse} />
        </Pressable>
      </View>
      <Text style={styles.disclaimer}>{t('Yapay zekâ yanıtıdır, hata içerebilir. Saat ve ücretleri resmî kaynaktan doğrula.')}</Text>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 12, paddingVertical: 11, gap: 9, borderRadius: 22, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#D9C9EE', backgroundColor: '#F5EEFF' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.accent },
  headerText: { flex: 1, minWidth: 0 },
  title: { color: travel.ink, fontSize: 18, lineHeight: 23, fontWeight: '900', letterSpacing: -0.2 },
  subtitle: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  note: { color: travel.muted, fontSize: 13, lineHeight: 19 },
  question: { alignSelf: 'flex-end', maxWidth: '86%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18,
    borderBottomRightRadius: 6, borderCurve: 'continuous', backgroundColor: travel.pine },
  questionText: { color: travel.inverse, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  answer: { alignSelf: 'stretch', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 18, borderBottomLeftRadius: 6,
    borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line, backgroundColor: '#FFFFFFC8' },
  answerText: { color: travel.ink, fontSize: 14, lineHeight: 21 },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  thinkingText: { color: travel.muted, fontSize: 13, fontWeight: '600' },
  errorRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  errorText: { flexShrink: 1, color: '#9B1C3A', fontSize: 13, lineHeight: 18 },
  retry: { minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 18, backgroundColor: '#FFFFFFA8',
    borderWidth: 1, borderColor: travel.line },
  retryText: { color: travel.pine, fontSize: 13, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { minHeight: 36, paddingHorizontal: 12, paddingVertical: 7, justifyContent: 'center', borderRadius: 18, borderCurve: 'continuous',
    borderWidth: 1, borderColor: travel.line, backgroundColor: '#FFFFFFB0' },
  chipText: { color: travel.pine, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, borderRadius: 22,
    borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface, color: travel.ink, fontSize: 15 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine },
  sendOff: { opacity: 0.4 },
  disclaimer: { color: travel.faint, fontSize: 11, lineHeight: 15 },
  pressed: { opacity: 0.65 },
});
