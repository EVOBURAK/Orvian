import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as Speech from 'expo-speech';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AnimatedIcon } from '../components/AnimatedIcon';
import { Choice, GlassCard, IconButton, ui } from '../components/ScreenKit';
import { useDiscovery } from '../context/DiscoveryContext';
import { getPlaceCoordinates, places as seedPlaces } from '../data/places';
import type { Place } from '../data/places';
import { nearestProvince } from '../services/currentLocation';
import { haptics } from '../services/haptics';
import { distanceMeters } from '../services/mapGeometry';
import { getPlaceSummary } from '../services/placeInsights';
import { formatDistance } from '../services/routing';
import { colors, radius, spacing } from '../theme';
import { useHerePoint } from './daylight';
import { toolStyles } from './ui';

/* 12 ─ Sesli rehber: yakındaki yerlerin Wikipedia özetini Türkçe okur (cihazın kendi sesi, internet yalnızca özet için) */
export function AudioGuideTool() {
  const here = useHerePoint();
  const { catalogPlaces } = useDiscovery();
  const [selected, setSelected] = useState<Place | null>(null);
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'speaking' | 'error'>('idle');
  const [rate, setRate] = useState(0.95);
  const candidates = useMemo(() => [...new Map([...seedPlaces, ...catalogPlaces].map((place) => [place.id, place])).values()]
    .filter((place) => place.sourceUrl && /wikipedia\.org\/wiki\//.test(place.sourceUrl))
    .flatMap((place) => { const point = getPlaceCoordinates(place); return point ? [{ place, distance: distanceMeters(here.point, point) }] : []; })
    .filter((item) => item.distance < 80_000).sort((a, b) => a.distance - b.distance).slice(0, 20), [catalogPlaces, here.point]);

  useEffect(() => () => { void Speech.stop(); }, []);

  async function play(place: Place) {
    await Speech.stop();
    setSelected(place);
    setState('loading');
    try {
      const summary = await getPlaceSummary(place);
      if (!summary?.extract) { setState('error'); return; }
      setText(summary.extract);
      setState('speaking');
      haptics.light();
      Speech.speak(place.name + '. ' + summary.extract, {
        language: /\/\/tr\./.test(place.sourceUrl ?? '') ? 'tr-TR' : 'en-US', rate,
        onDone: () => setState('idle'), onStopped: () => setState('idle'), onError: () => setState('error'),
      });
    } catch {
      setState('error');
    }
  }

  return <View style={toolStyles.stack}>
    {selected ? <GlassCard style={toolStyles.card}>
      <View style={toolStyles.row}>
        <AnimatedIcon name="consultation" size={44} mode={state === 'speaking' ? 'loop' : 'once'} />
        <View style={ui.flex}><Text style={ui.itemTitle}>{selected.name}</Text><Text style={ui.muted}>{state === 'loading' ? 'Hazırlanıyor…' : state === 'speaking' ? 'Dinliyorsun' : state === 'error' ? 'Bu yer için özet bulunamadı' : 'Bitti'}</Text></View>
        {state === 'speaking' ? <IconButton icon="stop" label="Durdur" onPress={() => { void Speech.stop(); setState('idle'); }} />
          : <IconButton icon="play" label="Yeniden dinle" onPress={() => { void play(selected); }} />}
      </View>
      {text ? <Text style={styles.transcript}>{text}</Text> : null}
      <View style={toolStyles.chips}>{[0.8, 0.95, 1.1].map((value) => <Choice key={value} label={value === 0.8 ? 'Yavaş' : value === 0.95 ? 'Normal' : 'Hızlı'} selected={rate === value} onPress={() => setRate(value)} />)}</View>
    </GlassCard> : null}
    <Text style={toolStyles.eyebrow}>YAKINDAKİ ANLATIMLI YERLER</Text>
    {candidates.length ? null : <Text style={ui.muted}>Yakında Wikipedia kaydı olan yer bulunamadı. Ana menüde bir bölgeyi tarayınca liste dolar.</Text>}
    {candidates.map(({ place, distance }) => <Pressable key={place.id} accessibilityRole="button" onPress={() => { void play(place); }} style={styles.row}>
      <Ionicons name={selected?.id === place.id && state === 'speaking' ? 'volume-high' : 'play-circle-outline'} size={24} color={colors.green} />
      <View style={ui.flex}><Text style={ui.itemTitle} numberOfLines={1}>{place.name}</Text><Text style={ui.muted}>{place.typeLabel ?? place.category} · {formatDistance(distance)}</Text></View>
      {selected?.id === place.id && state === 'loading' ? <ActivityIndicator color={colors.green} /> : null}
    </Pressable>)}
    <Text style={ui.muted}>Metinler Wikipedia’dan (CC BY-SA). Ses telefonunun kendi sesiyle okunur.</Text>
  </View>;
}

/* 13 ─ Cep sözlüğü (yurt dışı gezileri için) */
const languages = [
  { id: 'en', label: 'İngilizce', voice: 'en-US', flag: '🇬🇧' }, { id: 'de', label: 'Almanca', voice: 'de-DE', flag: '🇩🇪' },
  { id: 'fr', label: 'Fransızca', voice: 'fr-FR', flag: '🇫🇷' }, { id: 'es', label: 'İspanyolca', voice: 'es-ES', flag: '🇪🇸' },
  { id: 'it', label: 'İtalyanca', voice: 'it-IT', flag: '🇮🇹' },
] as const;
type Lang = typeof languages[number]['id'];
const phrases: Array<{ group: string; tr: string } & Record<Lang, string>> = [
  { group: 'Temel', tr: 'Merhaba', en: 'Hello', de: 'Hallo', fr: 'Bonjour', es: 'Hola', it: 'Ciao' },
  { group: 'Temel', tr: 'Teşekkür ederim', en: 'Thank you', de: 'Danke', fr: 'Merci', es: 'Gracias', it: 'Grazie' },
  { group: 'Temel', tr: 'Lütfen', en: 'Please', de: 'Bitte', fr: 'S’il vous plaît', es: 'Por favor', it: 'Per favore' },
  { group: 'Temel', tr: 'Affedersiniz', en: 'Excuse me', de: 'Entschuldigung', fr: 'Excusez-moi', es: 'Disculpe', it: 'Mi scusi' },
  { group: 'Temel', tr: 'İngilizce konuşuyor musunuz?', en: 'Do you speak English?', de: 'Sprechen Sie Englisch?', fr: 'Parlez-vous anglais ?', es: '¿Habla inglés?', it: 'Parla inglese?' },
  { group: 'Temel', tr: 'Anlamadım', en: 'I don’t understand.', de: 'Ich verstehe nicht.', fr: 'Je ne comprends pas.', es: 'No entiendo.', it: 'Non capisco.' },
  { group: 'Temel', tr: 'Hoşça kalın', en: 'Goodbye', de: 'Auf Wiedersehen', fr: 'Au revoir', es: 'Adiós', it: 'Arrivederci' },
  { group: 'Yön', tr: 'Tuvalet nerede?', en: 'Where is the toilet?', de: 'Wo ist die Toilette?', fr: 'Où sont les toilettes ?', es: '¿Dónde está el baño?', it: 'Dov’è il bagno?' },
  { group: 'Yön', tr: 'İstasyon nerede?', en: 'Where is the station?', de: 'Wo ist der Bahnhof?', fr: 'Où est la gare ?', es: '¿Dónde está la estación?', it: 'Dov’è la stazione?' },
  { group: 'Yön', tr: 'Kayboldum', en: 'I’m lost.', de: 'Ich habe mich verlaufen.', fr: 'Je suis perdu.', es: 'Estoy perdido.', it: 'Mi sono perso.' },
  { group: 'Yön', tr: 'Bir bilet, lütfen', en: 'One ticket, please.', de: 'Eine Fahrkarte, bitte.', fr: 'Un billet, s’il vous plaît.', es: 'Un billete, por favor.', it: 'Un biglietto, per favore.' },
  { group: 'Yeme-içme', tr: 'İki kişilik bir masa, lütfen', en: 'A table for two, please.', de: 'Einen Tisch für zwei, bitte.', fr: 'Une table pour deux, s’il vous plaît.', es: 'Una mesa para dos, por favor.', it: 'Un tavolo per due, per favore.' },
  { group: 'Yeme-içme', tr: 'Hesap, lütfen', en: 'The bill, please.', de: 'Die Rechnung, bitte.', fr: 'L’addition, s’il vous plaît.', es: 'La cuenta, por favor.', it: 'Il conto, per favore.' },
  { group: 'Yeme-içme', tr: 'Vejetaryenim', en: 'I’m vegetarian.', de: 'Ich bin Vegetarier.', fr: 'Je suis végétarien.', es: 'Soy vegetariano.', it: 'Sono vegetariano.' },
  { group: 'Yeme-içme', tr: 'Domuz eti yemiyorum', en: 'I don’t eat pork.', de: 'Ich esse kein Schweinefleisch.', fr: 'Je ne mange pas de porc.', es: 'No como cerdo.', it: 'Non mangio carne di maiale.' },
  { group: 'Alışveriş', tr: 'Bu ne kadar?', en: 'How much is this?', de: 'Wie viel kostet das?', fr: 'Combien ça coûte ?', es: '¿Cuánto cuesta esto?', it: 'Quanto costa?' },
  { group: 'Alışveriş', tr: 'Kartla ödeyebilir miyim?', en: 'Can I pay by card?', de: 'Kann ich mit Karte zahlen?', fr: 'Je peux payer par carte ?', es: '¿Puedo pagar con tarjeta?', it: 'Posso pagare con la carta?' },
  { group: 'Acil', tr: 'Yardım edin!', en: 'Help!', de: 'Hilfe!', fr: 'À l’aide !', es: '¡Ayuda!', it: 'Aiuto!' },
  { group: 'Acil', tr: 'Doktora ihtiyacım var', en: 'I need a doctor.', de: 'Ich brauche einen Arzt.', fr: 'J’ai besoin d’un médecin.', es: 'Necesito un médico.', it: 'Ho bisogno di un medico.' },
  { group: 'Acil', tr: 'Polisi arayın!', en: 'Call the police!', de: 'Rufen Sie die Polizei!', fr: 'Appelez la police !', es: '¡Llame a la policía!', it: 'Chiami la polizia!' },
];

export function PhrasebookTool() {
  const [lang, setLang] = useState<Lang>('en');
  const [group, setGroup] = useState('Temel');
  const [speaking, setSpeaking] = useState<string | null>(null);
  const meta = languages.find((item) => item.id === lang)!;
  useEffect(() => () => { void Speech.stop(); }, []);
  return <View style={toolStyles.stack}>
    <View style={toolStyles.chips}>{languages.map((item) => <Choice key={item.id} label={item.flag + ' ' + item.label} selected={lang === item.id} onPress={() => setLang(item.id)} />)}</View>
    <View style={toolStyles.chips}>{[...new Set(phrases.map((item) => item.group))].map((item) => <Choice key={item} label={item} selected={group === item} onPress={() => setGroup(item)} />)}</View>
    {phrases.filter((item) => item.group === group).map((item) => <Pressable key={item.tr} accessibilityRole="button" accessibilityLabel={item.tr + ': ' + item[lang] + ', sesli dinle'}
      onPress={() => { haptics.selection(); setSpeaking(item.tr); void Speech.stop(); Speech.speak(item[lang], { language: meta.voice, rate: 0.9, onDone: () => setSpeaking(null), onStopped: () => setSpeaking(null) }); }}
      style={styles.phrase}>
      <View style={ui.flex}><Text style={styles.foreign}>{item[lang]}</Text><Text style={ui.muted}>{item.tr}</Text></View>
      <Ionicons name={speaking === item.tr ? 'volume-high' : 'volume-medium-outline'} size={22} color={colors.green} />
    </Pressable>)}
    <Text style={ui.muted}>Dokununca telefonun kendi sesiyle telaffuz edilir. İnternet gerekmez.</Text>
  </View>;
}

/* 14 ─ Yöresel lezzetler (il il) */
export const regionalFoods: Record<string, string[]> = {
  Adana: ['Adana kebap', 'Şalgam', 'Bici bici'], Adıyaman: ['Çiğ köfte', 'Peynirli helva'], 'Afyonkarahisar': ['Afyon sucuğu', 'Kaymak', 'Lokum'],
  Amasya: ['Amasya elması', 'Bakla dolması'], Ankara: ['Ankara tava', 'Beypazarı kurusu'], Antalya: ['Piyaz', 'Şiş köfte', 'Hibeş'],
  Artvin: ['Laz böreği', 'Kuymak'], Aydın: ['Çine çöp şiş', 'İncir'], Balıkesir: ['Höşmerim', 'Susurluk ayranı ve tostu'],
  Bitlis: ['Büryan kebabı'], Bolu: ['Mengen pilavı', 'Abant kebabı'], Burdur: ['Burdur şiş', 'Ceviz ezmesi'], Bursa: ['İskender kebap', 'Kestane şekeri', 'Pideli köfte'],
  Çanakkale: ['Peynir helvası', 'Ezine peyniri'], Çorum: ['Leblebi', 'İskilip dolması'], Denizli: ['Denizli kebabı'],
  Diyarbakır: ['Kaburga dolması', 'Meftune', 'Burma kadayıf'], Edirne: ['Tava ciğer', 'Badem ezmesi'], Elazığ: ['Harput köftesi', 'Orcik'],
  Erzincan: ['Tulum peyniri'], Erzurum: ['Cağ kebabı', 'Kadayıf dolması'], Eskişehir: ['Çibörek', 'Met helvası'], Gaziantep: ['Baklava', 'Beyran', 'Ali Nazik', 'Yuvarlama'],
  Giresun: ['Fındık', 'Karalahana çorbası'], Gümüşhane: ['Pestil', 'Köme'], Hatay: ['Künefe', 'Oruk', 'Humus'], Isparta: ['Kabune pilavı', 'Gül reçeli'],
  Mersin: ['Tantuni', 'Cezerye'], İstanbul: ['Balık ekmek', 'Islak hamburger', 'Kokoreç'], İzmir: ['Boyoz', 'Kumru', 'Gevrek'],
  Kars: ['Kaz eti', 'Kars gravyeri'], Kastamonu: ['Etli ekmek', 'Siyez bulguru'], Kayseri: ['Mantı', 'Pastırma', 'Yağlama'],
  Kırklareli: ['Hardaliye'], Kocaeli: ['Pişmaniye'], Konya: ['Etli ekmek', 'Fırın kebabı', 'Bamya çorbası'], Kütahya: ['Cimcik', 'Sıkma'],
  Malatya: ['Kayısı', 'Kağıt kebabı'], Manisa: ['Mesir macunu', 'Manisa kebabı'], Kahramanmaraş: ['Maraş dondurması', 'Tarhana'],
  Mardin: ['Kaburga dolması', 'Sembusek', 'İkbebet'], Muğla: ['Çökertme kebabı', 'Keşkek'], Nevşehir: ['Testi kebabı'],
  Ordu: ['Fındık', 'Pancar çorbası'], Rize: ['Rize çayı', 'Muhlama', 'Hamsili pilav'], Sakarya: ['Islama köfte'], Samsun: ['Bafra pidesi', 'Nokul'],
  Siirt: ['Büryan kebabı', 'Perde pilavı'], Sinop: ['Sinop mantısı', 'Nokul'], Sivas: ['Sivas köftesi', 'Kesme çorbası'],
  Tekirdağ: ['Tekirdağ köftesi', 'Hayrabolu tatlısı'], Tokat: ['Tokat kebabı', 'Bat'], Trabzon: ['Akçaabat köftesi', 'Hamsi', 'Kuymak'],
  Şanlıurfa: ['Urfa kebabı', 'Çiğ köfte', 'Şıllık tatlısı'], Van: ['Van kahvaltısı', 'Otlu peynir'], Zonguldak: ['Kaçamak', 'Pumpuşka'],
  Karabük: ['Safranbolu lokumu', 'Bükme'], Kilis: ['Kilis tava'], Osmaniye: ['Yer fıstığı'], Düzce: ['Mancar çorbası'],
  Bartın: ['Pumpuşka'], Kırşehir: ['Çullama'], Niğde: ['Niğde gazozu', 'Tava'],
  Aksaray: ['Tava'], Karaman: ['Divle obruk peyniri'], Uşak: ['Tarhana'], Batman: ['Kitel'], Muş: ['Muş köftesi'],
  Ardahan: ['Kaz eti', 'Gravyer'], Iğdır: ['Bozbaş'], Bingöl: ['Bingöl balı'], Tunceli: ['Zerefet', 'Tunceli sarımsağı'],
};

export function RegionalFoodTool() {
  const here = useHerePoint();
  const local = nearestProvince(here.point)?.name;
  const [query, setQuery] = useState(local && regionalFoods[local] ? local : 'İstanbul');
  const provincesWithFood = Object.keys(regionalFoods).sort((a, b) => a.localeCompare(b, 'tr'));
  const dishes = regionalFoods[query] ?? [];
  return <View style={toolStyles.stack}>
    <GlassCard style={toolStyles.card}>
      <View style={toolStyles.row}>
        <AnimatedIcon name="tea" size={46} mode="once" />
        <View style={ui.flex}><Text style={toolStyles.eyebrow}>{query === local ? 'BULUNDUĞUN İL' : 'SEÇİLEN İL'}</Text><Text style={styles.province}>{query}</Text></View>
      </View>
      {dishes.map((dish) => <View key={dish} style={styles.dish}><Ionicons name="restaurant-outline" size={16} color={colors.coral} /><Text style={styles.dishText}>{dish}</Text></View>)}
      <Text style={ui.muted}>Yol üstündeki yöresel lokantaları rota ekranındaki “Lezzet” sekmesinde bulabilirsin.</Text>
    </GlassCard>
    <View style={toolStyles.chips}>{provincesWithFood.map((name) => <Choice key={name} label={name} selected={query === name} onPress={() => setQuery(name)} />)}</View>
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingVertical: spacing.xs },
  transcript: { fontSize: 15, lineHeight: 22, color: colors.ink },
  phrase: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  foreign: { fontSize: 18, fontWeight: '700', color: colors.ink },
  province: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  dish: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dishText: { fontSize: 17, fontWeight: '600', color: colors.ink },
});
