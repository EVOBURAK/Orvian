import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSocial } from '../../context/SocialContext';
import { getPlaceCoordinates, type Place } from '../../data/places';
import { t } from '../../i18n';
import { askAboutPlace } from '../../services/assistant';
import { haptics } from '../../services/haptics';
import { provinceFor } from '../../services/placeScope';
import { apiEnabled } from '../../services/social/api';
import { startingRequest, type TravelRequest } from '../../services/travelAssistant';
import { SignInPrompt } from '../account/SignInPrompt';
import { AssistantComposer } from '../assistant/AssistantComposer';
import { AnswerBubble, QuestionBubble } from '../assistant/Bubbles';
import type { ChatMessage } from '../assistant/chatStore';
import { useAssistantChat } from '../assistant/useAssistantChat';
import { OrvianAvatar } from '../OrvianAvatar';
import { PlusQuota } from '../PlusBanner';
import { Pressable } from '../Pressable';
import { Notice } from '../social/chat/ChatParts';
import { travel } from '../TravelUI';

/*
 * Yer kartında "Orvian'a sor" (21 Aralık 2026): yer hakkında sohbet; akan yanıt, sesli soru ve geçmiş tam ekran sayfayla aynı
 * parçalardan (components/assistant). Sohbet yerle birlikte saklanır, kart yeniden açılınca son soru görünür.
 * Sunucu adresi tanımlı değilse kart hiç görünmez; hesap bağlı değilse soru alanı yerine kısa bir not gösterilir.
 */
const SUGGESTIONS = ['Neden önemli?', 'Ne kadar zaman ayırmalıyım?', 'En iyi ne zaman gidilir?', 'Gitmeden bilmem gerekenler'];

/** Sohbet tam ekran sayfadan sürdürülürse konu bu yer olur. */
function requestFor(place: Place): TravelRequest | undefined {
  const point = getPlaceCoordinates(place);
  const city = point && provinceFor(point);
  return point && city ? { ...startingRequest(city.name, point), named: true,
    city: { key: 'yer-' + place.id, name: place.name, point, plate: city.plate, province: city.name, district: place.district === city.name ? undefined : place.district, kind: 'yer', type: place.typeLabel } } : undefined;
}

export function PlaceAssistant(props: { place: Place; summary?: string }) {
  const { status } = useSocial();
  if (!apiEnabled) return null;
  const ready = status === 'ready';
  return <View style={styles.card}>
    {ready ? <PlaceChat key={props.place.id} {...props} /> : <>
      <Header />
      {status === 'guest' ? <SignInPrompt bare icon="sparkles-outline" title={t('Yanıtı Orvian yazsın')} detail={t('Bu yer hakkında soru sormak için hesabınla giriş yap.')} />
        : <Text style={styles.note}>{status === 'connecting' ? t('Bağlanıyor…') : t('Asistanı kullanmak için Orvian hesabınla bağlan.')}</Text>}
    </>}
  </View>;
}

function Header({ thinking = false, attentive = false, onNew }: { thinking?: boolean; attentive?: boolean; onNew?: () => void }) {
  return <View style={styles.header}>
    <OrvianAvatar size={39} pose={thinking ? 'thinking' : attentive ? 'wide' : 'idle'} />
    <View style={styles.headerText}>
      <Text accessibilityRole="header" style={styles.title}>{t("Orvian'a sor")}</Text>
      <Text style={styles.subtitle}>{t('Bu yer hakkında merak ettiğini sor.')}</Text>
    </View>
    {onNew ? <Pressable accessibilityRole="button" accessibilityLabel={t('Yeni sohbet')} onPress={onNew} style={styles.fresh}>
      <Ionicons name="create-outline" size={20} color={travel.pine} />
    </Pressable> : null}
  </View>;
}

function PlaceChat({ place, summary }: { place: Place; summary?: string }) {
  const [draft, setDraft] = useState('');
  const [all, setAll] = useState(false);
  const chat = useAssistantChat({
    place: { id: place.id, name: place.name }, onDraft: setDraft, meta: () => ({ request: requestFor(place) }),
    answer: async (question, { permit, history, signal, onText, fresh }) => {
      await permit();
      return askAboutPlace(place, question, history, summary, { signal, onText, fresh });
    },
  });
  const { chat: { messages }, busy, phase, live, consentCard, problem } = chat;
  const act = useRef({ send, again: chat.again });
  act.current = { send, again: chat.again };
  const [talk] = useState(() => ({ suggest: (text: string) => act.current.send(text), again: () => { haptics.light(); act.current.again(); } }));
  function send(text: string) { setDraft(''); chat.send(text); }

  // Kart kısa kalsın: önceki sorular istenince açılır.
  const at = useMemo(() => Math.max(0, messages.findLastIndex((message) => message.role === 'user')), [messages]);
  const waiting = busy && !consentCard;
  // Yazılan yanıt listenin içinde durur: bitince aynı kimlikle mesaja döner, yazı baştan başlamaz.
  const pending = waiting && phase !== 'voice' ? live : undefined;
  const shown: Array<Partial<ChatMessage> & Pick<ChatMessage, 'id' | 'role'>> = [...(all ? messages : messages.slice(at)), ...(pending ? [{ ...pending, role: 'assistant' as const }] : [])];
  return <>
    <Header thinking={waiting} attentive={Boolean(draft.trim())} onNew={messages.length ? () => { haptics.selection(); setAll(false); setDraft(''); chat.startNew(); } : undefined} />
    {at > 0 && !all ? <Pressable accessibilityRole="button" onPress={() => setAll(true)} style={styles.older}>
      <Ionicons name="chevron-up" size={15} color={travel.pine} /><Text style={styles.olderText}>{t('Önceki sorular')}</Text>
    </Pressable> : null}
    {shown.map((message, index) => {
      const last = index === shown.length - 1;
      return message.role === 'user' ? <QuestionBubble key={message.id} message={message} transcribing={last && phase === 'voice'} />
        : <AnswerBubble key={message.id} compact message={message} question={shown[index - 1]?.text ?? ''} phase={message.id === pending?.id ? phase : undefined} animate={message.id === chat.freshId} last={last} active={false}
          onSuggest={talk.suggest} onAgain={talk.again} />;
    })}
    {consentCard}
    {problem ? <Notice text={problem.note} onRetry={problem.retry} onClose={() => chat.note(undefined)} /> : null}
    {!messages.length && !busy && !chat.loading ? <View style={styles.chips}>
      {SUGGESTIONS.map((item) => <Pressable key={item} accessibilityRole="button" onPress={() => send(t(item))} style={styles.chip}><Text style={styles.chipText}>{t(item)}</Text></Pressable>)}
    </View> : null}
    <AssistantComposer compact draft={draft} placeholder={t('Sorunu yaz…')} busy={busy} onDraft={setDraft} onSend={send} onStop={() => { haptics.light(); chat.cancel(); }}
      onVoice={chat.sendVoice} beforeRecording={chat.beforeRecording} onNote={chat.note} />
    <PlusQuota feature="ask" />
    <Text style={styles.disclaimer}>{t('Yapay zekâ yanıtıdır, hata içerebilir. Saat ve ücretleri resmî kaynaktan doğrula.')}</Text>
  </>;
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 12, paddingVertical: 11, gap: 11, borderRadius: 22, borderCurve: 'continuous', borderWidth: 1, borderColor: '#D9C9EE', backgroundColor: '#F5EEFF' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerText: { flex: 1, minWidth: 0 },
  title: { color: travel.ink, fontSize: 18, lineHeight: 23, fontWeight: '900', letterSpacing: -0.2 },
  subtitle: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  fresh: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFB0' },
  note: { color: travel.muted, fontSize: 13, lineHeight: 19 },
  older: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  olderText: { color: travel.pine, fontSize: 14, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { minHeight: 44, paddingHorizontal: 13, paddingVertical: 8, justifyContent: 'center', borderRadius: 20, borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line, backgroundColor: '#FFFFFFB0' },
  chipText: { color: travel.pine, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  disclaimer: { color: travel.faint, fontSize: 11, lineHeight: 15 },
});
