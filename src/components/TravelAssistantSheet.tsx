import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Image, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDiscovery } from '../context/DiscoveryContext';
import type { Place } from '../data/places';
import { catalogPlace } from '../data/turkeyPlaces';
import { t, tn, tx } from '../i18n';
import type { RootTabParamList } from '../navigation/types';
import { askChat } from '../services/assistant';
import { todayISO } from '../services/dates';
import { haptics } from '../services/haptics';
import { distanceMeters } from '../services/mapGeometry';
import { findMentions, nearestTown, prepareNames, sameSpot, spotArea, townSpots, type Spot } from '../services/placeNames';
import { isForeign } from '../services/travelFacts';
import { countPlus, newTripNeedsPlus } from '../services/plusGate';
import { calculateTrip, gatherFacts, hereSpot, isEmptyResult, placesInAnswer, readQuestion, spotStop, startingRequest,
  type Reading, type TravelRequest, type TravelResult } from '../services/travelAssistant';
import { AssistantComposer } from './assistant/AssistantComposer';
import { AnswerBubble, QuestionBubble } from './assistant/Bubbles';
import type { ChatMessage, Conversation } from './assistant/chatStore';
import { HistoryPanel } from './assistant/HistoryPanel';
import type { PlaceActions } from './assistant/PlaceRows';
import type { ResultActions } from './assistant/ResultCard';
import { starters } from './assistant/starters';
import { tone } from './assistant/tone';
import { TripForm, tools } from './assistant/TripForm';
import { TripPicker } from './assistant/TripPicker';
import { NotSent, useAssistantChat, type AskTools } from './assistant/useAssistantChat';
import { OrvianAvatar, orvianHello } from './OrvianAvatar';
import { Modal } from './Modal';
import { PlusQuota } from './PlusBanner';
import { Pressable } from './Pressable';
import { useShakeToAsk } from './ShakeToAsk';
import { Notice } from './social/chat/ChatParts';
import { TravelMark } from './TravelMark';

type Page = { page: 'chat' } | { page: 'history' } | { page: 'form'; start: TravelRequest; picking?: 'city' | 'from'; note?: string };
const label = (spot: Spot) => [tx(spot.name), spot.kind === 'il' ? t('Türkiye') : spotArea(spot)].filter(Boolean).join(' · ');

/** "Yakınımda ne var": yer sorudan değil konumdan bulunmuş. Konum ve ona yakın yerin adı sorulmadan gönderilmez. */
function fromLocation(reading: Reading, question: string, here: Spot | undefined) {
  const [topic] = reading.topics;
  if (!here || reading.topics.length !== 1 || topic.key.startsWith('adres-')) return false;
  return sameSpot(topic, nearestTown(here.point) ?? here) && !findMentions(question, { point: here.point, foreign: isForeign(question) }).length;
}
const townsNear = (here: Spot) => townSpots().filter((spot) => spot.type !== 'Semt').map((spot) => ({ spot, far: distanceMeters(spot.point, here.point) })).filter((item) => item.far < 60_000)
  .sort((a, b) => a.far - b.far).map((item) => item.spot).filter((spot, index, all) => all.findIndex((other) => sameSpot(other, spot)) === index).slice(0, 5);

/** "Orvian'a sor": sohbet, geçmiş sohbetler ve seçerek isteme (gezi planı, güzergâh, konaklama). */
export function TravelAssistantSheet({ close }: { close: () => void }) {
  const nav = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const { region, regionPoint, registerPlaces, visitedPlaceIds, setRoutePreferences, requestTripDayRoute, trips, createTrip, updateTrip } = useDiscovery();
  const [view, show] = useState<Page>({ page: 'chat' });
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState<Place>();
  const [shake] = useShakeToAsk();
  const [examples] = useState(() => starters(trips));
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [room, setRoom] = useState(0);
  /** Sohbetin son isteği ve okuması: "peki orada ne yenir?", "3 gün olsun" bunlara dayanır. */
  const request = useRef<TravelRequest>(startingRequest(region, regionPoint));
  const lastReading = useRef<Reading | undefined>(undefined);
  const lastQuestion = useRef('');

  // Ad dizini sayfanın açılış hareketi bitince arka planda kurulur; ilk soruda beklenmez.
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => { void prepareNames(controller.signal).catch(() => undefined); }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, []);

  async function answer(question: string, step: AskTools, given?: unknown): Promise<Omit<ChatMessage, 'id' | 'at' | 'role'>> {
    const { signal } = step;
    const asked = given as Reading | undefined;
    // Ara sorudan sonra da aynı yere ait en son hesap bağlamda kalır.
    const earlier = chat.chat.messages.findLast((message) => message.result && message.request
      && message.request.kind === request.current.kind && sameSpot(message.request.city, request.current.city));
    const reading = asked ?? await readQuestion(request.current, question, earlier?.result?.kind, signal);
    if (signal.aborted) throw new Error('aborted');
    const { req, calculate } = reading;
    if (!asked) lastQuestion.current = question;
    if (calculate && req.kind === 'route' && (reading.unclear || sameSpot(req.from, req.city))) {
      show({ page: 'form', start: req, picking: 'city', note: t('Nereye gitmek istediğini seç.') });
      throw new NotSent();
    }
    const here = hereSpot();
    if (!asked && fromLocation(reading, question, here)) {
      lastReading.current = { ...reading, others: [] };
      return { text: t('Konumunu göndermiyorum, bu yüzden nerede olduğunu bilmiyorum. Hangi yer için bakayım?'), others: townsNear(here!) };
    }
    lastReading.current = reading;
    const facts = gatherFacts(reading, question, signal);
    facts.catch(() => undefined);
    // Aynı yer konuşulurken hesap sohbetin bilgisinde kalır, kartı yinelenmez.
    let result = !calculate && earlier?.request && sameSpot(req.city, earlier.request.city) ? earlier.result : undefined;
    if (calculate) {
      step.stage('calc');
      result = await calculateTrip(req, new Set(visitedPlaceIds), signal, (value) => { if (!isEmptyResult(value)) step.patch({ result: value, request: req }); })
        // Rota ya da liste çıkmazsa sohbette soru yine cevaplanır; formda ise "bulunamadı" yazar.
        .catch((error: unknown) => { if (signal.aborted || asked) throw error; return undefined; });
      if (signal.aborted) throw new Error('aborted');
      if (isEmptyResult(result)) {
        if (asked) throw new NotSent(t('Sonuç bulunamadı'));
        step.patch({ result: undefined, request: undefined });
        result = undefined;
      }
      if (result) step.patch({ result, request: req });
    }
    request.current = req;
    const about = reading.topics.length > 1 && !calculate ? reading.topics.map((spot) => tx(spot.name)).join(' · ') : req.named || calculate ? label(req.city) : t('Türkiye');
    step.patch({ about });
    step.stage('think');
    try {
      await step.permit();
    } catch (error) {
      // Hesap yazılı yanıt olmadan da işe yarar: kart sohbette kalır.
      if (error instanceof NotSent && calculate && result) return { text: error.note ?? t('Hazır. Yazılı yanıt için soru hakkın dolmuş.'), about, result, request: req };
      throw error;
    }
    const reply = await askChat(reading, result, await facts, question, step.history, { signal, onText: step.onText, fresh: step.fresh });
    const known = chat.chat.messages.flatMap((message) => message.topics ?? []);
    const topics = calculate ? [] : (reading.topics.length ? reading.topics : req.named ? [req.city] : [])
      .filter((spot) => spot.kind !== 'il' && spot.kind !== 'bölge' && spot.key !== 'konum' && !known.some((other) => sameSpot(other, spot)));
    return { ...reply, about, topics, others: reading.others, spots: placesInAnswer(reply.text, reading, result), ...(calculate && result && { result, request: req }) };
  }

  const chat = useAssistantChat({
    answer, onDraft: setDraft,
    meta: () => ({ request: request.current, reading: lastReading.current }),
    restored: (saved: Conversation | undefined) => {
      request.current = saved?.request ?? startingRequest(region, regionPoint);
      lastReading.current = saved?.reading;
      lastQuestion.current = saved?.messages.findLast((message) => message.role === 'user')?.text ?? '';
    },
  });
  const { messages } = chat.chat;
  const { busy, live, phase } = chat;

  function leave() { chat.cancel(); Keyboard.dismiss(); close(); }
  function back() {
    if (adding) setAdding(undefined);
    else if (view.page !== 'chat') show({ page: 'chat' });
    else leave();
  }
  function send(text: string, given?: Reading) { setDraft(''); chat.send(text, given); }
  function runForm(r: TravelRequest) {
    if (r.kind === 'route' && sameSpot(r.from, r.city)) { show({ page: 'form', start: r, picking: 'city', note: t('Nereye gitmek istediğini seç.') }); return; }
    show({ page: 'chat' });
    const text = (r.kind === 'route' ? tx(r.from.name) + ' → ' : '') + tx(r.city.name) + ' · ' + t(tools.find((tool) => tool.kind === r.kind)!.title)
      + (r.kind === 'plan' ? ' · ' + r.days + ' ' + t('Gün') + ' · ' + t('Günlük durak') + ' ' + r.count + ' · ' + tn('{n} saat', r.hours ?? 8) : '');
    lastQuestion.current = text;
    send(text, { req: { ...r, named: true, tour: undefined }, topics: [r.city], others: [], calculate: true });
  }
  function openForm(kind: TravelRequest['kind']) {
    const here = hereSpot();
    const r = { ...request.current, kind, ...(kind === 'route' && here && !sameSpot(here, request.current.city) && { from: here }) };
    show({ page: 'form', start: r, picking: kind === 'route' && sameSpot(r.from, r.city) ? 'city' : undefined });
  }

  const visit = (params: RootTabParamList['Harita']) => { leave(); nav.navigate('Harita', params); };
  /** Balonlardaki düğmeler. Balonlar ezberlenir (memo): kimliği değişmeyen `places` ve `results` hep son hâli çağırır. */
  const act = {
    /** "Başka bir Edremit" ya da "yakınımda" için seçilen yer: aynı soru, bu yerle. */
    instead(spot: Spot) {
      const reading = lastReading.current;
      if (!reading || !lastQuestion.current) return;
      send(label(spot) + ' · ' + lastQuestion.current, { ...reading, req: { ...reading.req, city: spot, named: true, tour: undefined }, topics: [spot],
        others: reading.others.length ? [reading.req.city, ...reading.others.filter((other) => other.key !== spot.key)] : [] });
    },
    send,
    again() { haptics.light(); chat.again(); },
    open(spot: Spot) {
      const place = spot.row === undefined ? undefined : catalogPlace(spot.row);
      visit(place ? { focusPlace: place, focusRequest: Date.now() } : { pinAt: { ...spot.point, name: spot.name, request: Date.now() } });
    },
    directions: (spot: Spot) => visit({ directionsTo: { name: spot.name, ...spot.point } }),
    place: (place: Place) => visit({ focusPlace: place, focusRequest: Date.now() }),
    hotels: ({ city }: TravelRequest) => visit({ focusCity: { plate: city.plate, stays: true, center: city.kind === 'il' ? undefined : city.point, request: Date.now() } }),
    route(stops: Parameters<ResultActions['onRoute']>[0], mode: TravelRequest['mode']) {
      registerPlaces(stops.slice(1).map((stop) => stop.place));
      setRoutePreferences({ mode });
      requestTripDayRoute(stops, false);
      visit(undefined);
    },
    save(r: TravelRequest, result: Extract<TravelResult, { kind: 'plan' }>) {
      if (!result.days.length || newTripNeedsPlus(trips)) return;
      registerPlaces(result.days.flatMap((day) => day.stops.map((stop) => stop.place)));
      const id = createTrip({ title: tx(r.city.name) + ' · ' + t('Gezi planı'), destination: r.city.name, destinationPoint: r.city.point, startDate: todayISO(), dayCount: result.days.length, color: '#5935B1' });
      updateTrip(id, (trip) => ({ ...trip, days: result.days.map((day) => ({ placeIds: day.stops.map((stop) => stop.place.id), note: '' })) }));
      countPlus('newTrip');
      haptics.success();
      leave();
      nav.navigate('Geziler', { openTripId: id });
    },
  };
  const latest = useRef(act);
  latest.current = act;
  const [places] = useState<PlaceActions>(() => ({
    onOpen: (spot) => latest.current.open(spot), onDirections: (spot) => latest.current.directions(spot),
    onAdd: (spot) => { haptics.selection(); Keyboard.dismiss(); setAdding(spotStop(spot).place); },
  }));
  const [results] = useState<ResultActions>(() => ({
    onRoute: (stops, mode) => latest.current.route(stops, mode), onPlace: (place) => latest.current.place(place),
    onHotels: (r) => latest.current.hotels(r), onSave: (r, result) => latest.current.save(r, result),
  }));
  const [talk] = useState(() => ({ suggest: (text: string) => latest.current.send(text), again: () => latest.current.again(), instead: (spot: Spot) => latest.current.instead(spot) }));

  // Soru ve yanıtı birlikte durur: yeni soru ekranın başına gelir, yanıt altına yazılır; uzun yanıtta sona atlanmaz.
  const pairs = useMemo(() => {
    const list: Array<{ question?: ChatMessage; answer?: ChatMessage }> = [];
    for (const message of messages) if (message.role === 'user') list.push({ question: message }); else if (list.length && !list.at(-1)!.answer) list.at(-1)!.answer = message; else list.push({ answer: message });
    return list;
  }, [messages]);
  const asking = useRef<string | undefined>(undefined);
  /** Açılan sohbet sonda durur; satırlar yerleşirken boy değiştikçe, ekrana dokunulana ya da soru sorulana kadar. */
  const atEnd = useRef(true);
  const jumped = useRef<string | undefined>(undefined);
  const lastId = pairs.at(-1)?.question?.id;
  if (busy && lastId) { asking.current = lastId; atEnd.current = false; }
  const inSession = Boolean(lastId && asking.current === lastId);
  const chatId = chat.chat.id;
  const [opened, setOpened] = useState(false);
  useLayoutEffect(() => {
    atEnd.current = true;
    // Android pencere açılınca odağı seçilebilir ilk yazıya verip listeyi başa alıyor: pencere açıldıktan sonra yinelenir.
    // Boş sohbette karşılama ekranı baştan görünür (sona kaydırınca kedinin başı kesiliyordu).
    const timers = [120, 500].map((ms) => setTimeout(() => {
      if (atEnd.current && lastId) scroll.current?.scrollToEnd({ animated: false });
      else if (!lastId) scroll.current?.scrollTo({ y: 0, animated: false });
    }, ms));
    return () => timers.forEach(clearTimeout);
  }, [chatId, view.page, opened]); // eslint-disable-line react-hooks/exhaustive-deps
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(true));
    const hidden = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);

  const empty = !messages.length && !busy;
  const waiting = busy && !chat.consentCard;
  const last = messages.findLast((message) => message.role === 'assistant');
  const title = view.page === 'form' ? t(tools.find((tool) => tool.kind === view.start.kind)!.title) : view.page === 'history' ? t('Sohbetler') : t("Orvian'a sor");
  const subtitle = view.page === 'history' ? '' : waiting ? t(phase === 'write' ? 'Yazıyor…' : phase === 'calc' ? 'Hesaplanıyor…' : phase === 'voice' ? 'Yazıya çevriliyor…' : 'Orvian düşünüyor…') : last?.about ?? t('Türkiye gezi arkadaşın');

  return <Modal visible animationType="slide" presentationStyle="fullScreen" onShow={() => setOpened(true)} onRequestClose={back}>
    <LinearGradient colors={['#F1EAFF', '#FAF9FE', '#EFEAFB']} style={StyleSheet.absoluteFill} />
    <SafeAreaView style={s.fill}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.shell}>
        <View style={s.header}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Geri dön')} onPress={back} style={s.round}><Ionicons name="chevron-back" size={24} color={tone.accent} /></Pressable>
          {view.page === 'chat' ? <OrvianAvatar size={40} pose={waiting ? 'thinking' : draft.trim() || chat.consentCard ? 'wide' : 'idle'} /> : null}
          <View style={s.flex}>
            <Text accessibilityRole="header" style={s.title} numberOfLines={1}>{title}</Text>
            {subtitle ? <Text style={s.meta} numberOfLines={1}>{subtitle}</Text> : null}
          </View>
          {view.page === 'chat' ? <Pressable accessibilityRole="button" accessibilityLabel={t('Sohbetler')} onPress={() => { Keyboard.dismiss(); show({ page: 'history' }); }} style={s.round}>
            <TravelMark name="history" size={24} /></Pressable> : null}
          {view.page === 'history' || (view.page === 'chat' && messages.length) ? <Pressable accessibilityRole="button" accessibilityLabel={t('Yeni sohbet')}
            onPress={() => { haptics.selection(); setDraft(''); chat.startNew(); show({ page: 'chat' }); }} style={s.round}>
            <TravelMark name="compose" size={24} /></Pressable> : null}
        </View>

        {view.page === 'form' ? <TripForm key={view.start.kind + (view.note ?? '')} start={view.start} picking={view.picking} note={view.note} onRun={runForm} />
          : view.page === 'history' ? <HistoryPanel owner={chat.owner} currentId={chatId}
            onOpen={(id) => { haptics.selection(); if (id === chatId && messages.length) show({ page: 'chat' }); else void chat.openSaved(id).then((found) => { if (found) show({ page: 'chat' }); }); }}
            onRemoved={(ids) => { if (ids.includes(chatId)) chat.startNew(); }} onNew={() => { chat.startNew(); show({ page: 'chat' }); }} />
          : <>
          <ScrollView key={chatId} ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}
            contentContainerStyle={s.list} onLayout={(event) => setRoom(event.nativeEvent.layout.height)} onTouchStart={() => { atEnd.current = false; }}
            onContentSizeChange={() => { if (atEnd.current && messages.length) scroll.current?.scrollToEnd({ animated: false }); }}>
            {empty && !chat.loading ? <View style={s.welcome}>
              <View style={s.hello}>
                <Image source={orvianHello} resizeMode="contain" fadeDuration={0} accessible={false} style={s.cat} />
                <Text accessibilityRole="header" style={s.greeting}>{t('Nereye gidiyoruz?')}</Text>
                <Text style={s.lead}>{t('Bir yer sor, plan iste ya da aklındakini sesli anlat.')}</Text>
              </View>
              {tools.map((tool, index) => <Pressable key={tool.kind} accessibilityRole="button" onPress={() => openForm(tool.kind)} style={s.tool}>
                <TravelMark name={tool.kind} size={42} delay={100 + index * 65} />
                <View style={s.flex}><Text style={s.name}>{t(tool.title)}</Text><Text style={s.meta}>{t(tool.example)}</Text></View>
                <Ionicons name="chevron-forward" size={17} color={tone.accent} />
              </Pressable>)}
              <View style={s.chips}>{examples.map((example) => <Pressable key={example} accessibilityRole="button" onPress={() => send(example)} style={s.chip}><Text style={s.chipText}>{example}</Text></Pressable>)}</View>
              {shake ? <View style={s.tip}><Ionicons name="phone-portrait-outline" size={15} color={tone.muted} /><Text style={s.meta}>{t('Telefonunu sallayınca da açılır')}</Text></View> : null}
            </View> : null}
            {pairs.map(({ question, answer: reply }, index) => {
              const final = index === pairs.length - 1;
              const shown = reply ?? (final && busy && phase !== 'voice' && (!chat.consentCard || live?.result) ? live : undefined);
              return <View key={question?.id ?? reply!.id} style={[s.pair, final && inSession && { minHeight: room - 28 }]}
                onLayout={final && inSession ? (event) => { if (jumped.current !== lastId) { jumped.current = lastId; scroll.current?.scrollTo({ y: event.nativeEvent.layout.y - 6, animated: true }); } } : undefined}>
                {question ? <QuestionBubble message={question} transcribing={final && phase === 'voice'} /> : null}
                {shown ? <AnswerBubble key={shown.id} message={shown} question={question?.text ?? ''} phase={reply || chat.consentCard ? undefined : phase} animate={shown.id === chat.freshId} last={final} active={final}
                  onSuggest={talk.suggest} onAgain={talk.again} onOther={talk.instead} places={places} results={results} /> : null}
                {final ? chat.consentCard : null}
                {final && chat.problem ? <Notice text={chat.problem.note} onRetry={chat.problem.retry} onClose={() => chat.note(undefined)} /> : null}
              </View>;
            })}
          </ScrollView>
          {messages.length && !busy && !typing ? <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.strip} contentContainerStyle={s.stripList}>
            {tools.map((tool) => <Pressable key={tool.kind} accessibilityRole="button" onPress={() => openForm(tool.kind)} style={s.shortcut}>
              <TravelMark name={tool.kind} size={20} /><Text style={s.chipText}>{t(tool.title)}</Text></Pressable>)}
          </ScrollView> : null}
          {!messages.length && chat.consentCard ? <View style={s.pad}>{chat.consentCard}</View> : null}
          {!messages.length && chat.problem ? <Notice text={chat.problem.note} onRetry={chat.problem.retry} onClose={() => chat.note(undefined)} /> : null}
          <View style={s.bottom}>
            <PlusQuota feature="ask" />
            <AssistantComposer draft={draft} placeholder={messages.length ? t('Başka bir şey sor…') : t('Örn. Şirince’de ne yapılır?')} busy={busy} onDraft={setDraft} onSend={(text) => send(text)}
              onStop={() => { haptics.light(); chat.cancel(); }} onVoice={chat.sendVoice} beforeRecording={chat.beforeRecording} onNote={chat.note} />
            {messages.length && !typing ? <Text style={s.caution}>{t('Yapay zekâ yanıtıdır, hata içerebilir. Saat ve ücretleri resmî kaynaktan doğrula.')}</Text> : null}
          </View>
        </>}
      </KeyboardAvoidingView>
    </SafeAreaView>
    {adding ? <SafeAreaView edges={['bottom']} style={StyleSheet.absoluteFill}>
      <TripPicker place={adding} onClose={() => setAdding(undefined)} onAdded={(trip) => { chat.note(t('{place}, {trip} gezisine eklendi.', { place: tx(adding.name), trip })); setAdding(undefined); }}
        onCreate={() => { const place = adding; setAdding(undefined); leave(); nav.navigate('Geziler', { newTripPlace: place }); }} />
    </SafeAreaView> : null}
  </Modal>;
}

const s = StyleSheet.create({
  fill: { flex: 1 }, flex: { flex: 1, minWidth: 0 },
  shell: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, paddingVertical: 8 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFDB' },
  title: { color: tone.ink, fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3 },
  meta: { flexShrink: 1, color: tone.muted, fontSize: 13, lineHeight: 18 },
  name: { color: tone.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  list: { gap: 20, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 18 },
  pair: { gap: 14 },
  welcome: { gap: 12, paddingTop: 10 },
  cat: { width: 122, height: 160 },
  hello: { alignItems: 'center', gap: 5, paddingBottom: 6 },
  greeting: { color: tone.ink, fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' },
  lead: { maxWidth: 320, color: tone.muted, fontSize: 15.5, lineHeight: 22, textAlign: 'center' },
  tool: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 22, borderCurve: 'continuous', backgroundColor: tone.card, borderWidth: 1, borderColor: tone.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 9, justifyContent: 'center', borderRadius: 20, borderCurve: 'continuous', borderWidth: 1, borderColor: '#D9CBF3', backgroundColor: '#FBF9FF' },
  chipText: { color: tone.accent, fontSize: 14.5, lineHeight: 20, fontWeight: '600' },
  tip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  strip: { flexGrow: 0, flexShrink: 0 },
  stripList: { gap: 8, paddingHorizontal: 14, paddingVertical: 6 },
  shortcut: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 14, borderRadius: 22, borderCurve: 'continuous', backgroundColor: tone.card, borderWidth: 1, borderColor: tone.line },
  pad: { paddingHorizontal: 14 },
  bottom: { paddingHorizontal: 14, paddingBottom: 8 },
  caution: { paddingTop: 6, color: tone.faint, fontSize: 11.5, lineHeight: 15, textAlign: 'center' },
});
