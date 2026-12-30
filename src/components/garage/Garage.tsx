import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { KeyboardTypeOptions } from 'react-native';
import { usePremium } from '../../context/PremiumContext';
import { bodyOf, modelFuels, suggestBrands, suggestModels, findBrand } from '../../data/carModels';
import { plusLooks } from '../../data/plus';
import { carBodies, type CarBody } from '../../data/carBodies';
import { newId, useStored } from '../../features/storage';
import { currentLocale, t } from '../../i18n';
import { formatDistance } from '../../i18n/routeUnits';
import { Alert } from '../../services/appAlert';
import { aiEstimate, carColors, carName, listEstimate, measuredConsumption, useGarage, type AiEstimate, type Car, type CarColor } from '../../services/garage';
import { haptics } from '../../services/haptics';
import { pin } from '../../appearance/darkColors';
import { countPlus, plusNeeded, plusNeededFor, plusOnly } from '../../services/plusGate';
import { fuelUnits, type FuelKind } from '../../services/tripInsights';
import { PlusCorner } from '../PlusBadge';
import { PlusQuota } from '../PlusBanner';
import { CarArt } from './CarArt';
import { Pressable } from '../Pressable';
import { Sheet } from '../Sheet';
import { TravelButton, TravelPanel, travel } from '../TravelUI';

/*
 * GARAJIM (30 Aralık 2026): Ayarlar › Aracım sayfası ve rota panelindeki yakıt satırından açılan pencere aynı bileşendir.
 * Marka ve model yazılınca tüketim kendiliğinden gelir; "Yapay zekâ ile hesapla" yılı ve motoru da hesaba katar; yakıt
 * defteri doldukça yerini aracın gerçek tüketimi alır. Hesaplar services/garage.ts'te.
 */
export const fuelLabels: Record<FuelKind, string> = { benzin: 'Benzin', dizel: 'Dizel', lpg: 'LPG', hibrit: 'Hibrit', elektrik: 'Elektrik' };
const fuelDefaults: Record<FuelKind, number> = { benzin: 7, dizel: 5.5, lpg: 9, hibrit: 5, elektrik: 17 };
const sourceText = { self: 'Senin girdiğin', list: 'Modelinin tahmini', ai: 'Yapay zekâ tahmini', log: 'Yakıt defterinden ölçüldü' } as const;

const number = (value: number, digits = 1) => value.toLocaleString(currentLocale(), { maximumFractionDigits: digits });
const readNumber = (text: string) => { const value = Number(text.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(value) && value > 0 ? value : undefined; };
/** Kilometre ve yıl: yalnız rakamlar ("145.000" yazılsa da 145000). */
const readWhole = (text: string) => Number(text.replace(/\D/g, '')) || undefined;
const paintOf = (car: Car) => carColors[car.color ?? 'mavi'].paint;

/** Yazarken bekler, alandan çıkınca bildirir: her tuşta depoya yazılıp harita ekranı yeniden çizilmesin. */
function Entry({ label, value, onCommit, onDraft, keyboard = 'default', max = 40, placeholder }: {
  label: string; value: string; onCommit: (text: string) => void; onDraft?: (text: string) => void; keyboard?: KeyboardTypeOptions; max?: number; placeholder?: string;
}) {
  const [text, setText] = useState(value);
  const latest = useRef({ text, value, onCommit });
  latest.current = { text, value, onCommit };
  useEffect(() => { setText(value); }, [value]);
  const commit = () => { const { text: now, value: before, onCommit: save } = latest.current; if (now.trim() !== before) save(now.trim()); };
  // Pencere klavye açıkken kapatılırsa yazılan kaybolmasın.
  useEffect(() => commit, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <View style={styles.entry}>
    <Text style={styles.entryLabel} numberOfLines={1}>{label}</Text>
    <TextInput value={text} onChangeText={(next) => { setText(next); onDraft?.(next); }} onBlur={commit} onSubmitEditing={commit} accessibilityLabel={label} returnKeyType="done"
      keyboardType={keyboard} maxLength={max} placeholder={placeholder} placeholderTextColor={travel.faint} autoCorrect={false} style={styles.input} />
  </View>;
}

function Chips({ items, selected, onPress }: { items: readonly string[]; selected?: string; onPress: (item: string) => void }) {
  if (!items.length) return null;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
    {items.map((item) => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: item === selected }} onPress={() => { haptics.selection(); onPress(item); }}
      style={({ pressed }) => [styles.chip, item === selected && styles.chipOn, pressed && styles.pressed]}>
      <Text style={[styles.chipText, item === selected && styles.chipTextOn]}>{item}</Text>
    </Pressable>)}
  </ScrollView>;
}

export function GarageView() {
  const garage = useGarage();
  const { limited } = usePremium();
  const { cars, active: car, save, choose, remove } = garage;
  const [brandDraft, setBrandDraft] = useState<string>();
  const [modelDraft, setModelDraft] = useState<string>();
  const [aiAllowed, setAiAllowed] = useStored('ai.vehicle', false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<AiEstimate & { car: string }>();
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { setBrandDraft(undefined); setModelDraft(undefined); }, [car.id]);

  /** Marka, model, yıl, km ya da yakıt değişince: tüketimi kişi kendisi girmediyse ya da ölçülmediyse listeden yenile. */
  function update(patch: Partial<Car>) {
    const next: Car = { ...car, ...patch };
    const fuels = modelFuels(next.brand ?? '', next.model ?? '');
    if (('model' in patch || 'brand' in patch) && fuels.length && !fuels.includes(next.fuel)) next.fuel = fuels[0];
    if (next.fuel !== car.fuel) next.price = undefined;
    const identity = next.brand !== car.brand || next.model !== car.model || next.fuel !== car.fuel;
    if (identity || next.source === 'list') {
      const estimate = listEstimate(next);
      if (estimate !== undefined) Object.assign(next, { consumption: estimate, source: 'list' });
      else if (next.fuel !== car.fuel) Object.assign(next, { consumption: fuelDefaults[next.fuel], source: undefined });
    }
    if (identity) setAnswer(undefined);
    // Elle seçilen gövde yeni modele taşınmaz.
    if (next.model !== car.model) next.body = undefined;
    save(next);
  }
  function addCar() {
    if (plusNeededFor('garage', cars.length)) return;
    haptics.selection();
    save({ id: newId(), fuel: 'benzin', consumption: fuelDefaults.benzin, color: 'beyaz' });
  }
  async function calculate() {
    Keyboard.dismiss();
    setBusy(true);
    setAnswer(undefined);
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await aiEstimate(car, controller.signal);
      if (controller.signal.aborted) return;
      if (result) {
        haptics.success();
        setAnswer({ ...result, car: car.id });
        save({ ...car, consumption: result.consumption, source: 'ai' });
      } else {
        const estimate = listEstimate(car);
        if (estimate === undefined) Alert.alert(t('Hesaplanamadı'), t('Bu araç için tahmin bulunamadı. Tüketimi elle girebilirsin.'));
        else save({ ...car, consumption: estimate, source: 'list' });
      }
    } catch (error) {
      if (!controller.signal.aborted) Alert.alert(t('Hesaplanamadı'), error instanceof Error ? t(error.message) : t('Biraz sonra tekrar dene.'));
    } finally {
      if (request.current === controller) setBusy(false);
    }
  }
  function askAi() {
    if (aiAllowed) { void calculate(); return; }
    Alert.alert(t('Yapay zekâ hesaplasın mı?'), t('Yalnız marka, model, yıl ve yakıt türü Orvian sunucusundan yapay zekâ sağlayıcımız Cloudflare’e gönderilir. Kilometren ve adın gönderilmez.'), [
      { text: t('Vazgeç'), style: 'cancel' }, { text: t('Kabul et ve hesapla'), onPress: () => { setAiAllowed(true); void calculate(); } }]);
  }

  const body = car.body ?? bodyOf(car.brand, car.model);
  const unit = fuelUnits[car.fuel];
  const step = car.fuel === 'elektrik' ? 1 : 0.5;
  const setConsumption = (value: number) => { haptics.selection(); save({ ...car, consumption: Math.round(Math.max(1, Math.min(60, value)) * 10) / 10, source: 'self' }); };
  const brands = brandDraft !== undefined ? suggestBrands(brandDraft).slice(0, 12) : car.brand ? [] : suggestBrands('').slice(0, 12);
  const brand = findBrand(brandDraft ?? car.brand ?? '');
  const models = brand && (modelDraft !== undefined || !car.model) ? suggestModels(brand, modelDraft ?? '').slice(0, 14) : [];
  const known = modelFuels(car.brand ?? '', car.model ?? '');

  return <View style={styles.stack}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cars}>
      {cars.map((item, index) => {
        const selected = item.id === car.id;
        const name = carName(item) || t('{n}. araç', { n: index + 1 });
        return <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={name}
          onPress={() => { if (selected) return; haptics.selection(); choose(item.id); }} style={({ pressed }) => [styles.car, selected && styles.carOn, pressed && styles.pressed]}>
          <CarArt body={item.body ?? bodyOf(item.brand, item.model)} color={paintOf(item)} size={82} />
          <Text style={styles.carName} numberOfLines={1}>{name}</Text>
          <Text style={styles.carDetail} numberOfLines={1}>{number(item.consumption) + ' ' + fuelUnits[item.fuel]}</Text>
        </Pressable>;
      })}
      <Pressable accessibilityRole="button" onPress={addCar} style={({ pressed }) => [styles.car, styles.carAdd, pressed && styles.pressed]}>
        <Ionicons name="add" size={26} color={travel.pine} />
        <Text style={styles.carName}>{t('Araç ekle')}</Text>
        {limited && cars.length > 0 ? <PlusCorner /> : null}
      </Pressable>
    </ScrollView>

    <TravelPanel style={styles.card}>
      <View style={styles.pair}>
        <Entry key={'marka-' + car.id} label={t('Marka')} value={car.brand ?? ''} placeholder="Fiat" onDraft={setBrandDraft}
          onCommit={(text) => { setBrandDraft(undefined); const next = findBrand(text) ?? text; update({ brand: next || undefined, ...(next !== car.brand && { model: undefined }) }); }} />
        <Entry key={'model-' + car.id} label={t('Model')} value={car.model ?? ''} placeholder={models[0] ?? 'Egea'} onDraft={setModelDraft}
          onCommit={(text) => { setModelDraft(undefined); update({ model: text || undefined }); }} />
      </View>
      <Chips items={brands} selected={car.brand} onPress={(item) => { setBrandDraft(undefined); setModelDraft(undefined); update({ brand: item, model: item === car.brand ? car.model : undefined }); }} />
      <Chips items={models} selected={car.model} onPress={(item) => { Keyboard.dismiss(); setBrandDraft(undefined); setModelDraft(undefined); update({ brand, model: item }); }} />
      <View style={styles.pair}>
        <Entry key={'yil-' + car.id} label={t('Yıl')} value={car.year ? String(car.year) : ''} placeholder="2021" keyboard="number-pad" max={4}
          onCommit={(text) => { const year = readWhole(text); update({ year: year && year >= 1950 && year <= new Date().getFullYear() + 1 ? year : undefined }); }} />
        <Entry key={'km-' + car.id} label={t('Kilometre')} value={car.km ? car.km.toLocaleString(currentLocale()) : ''} placeholder="85.000" keyboard="number-pad" max={11}
          onCommit={(text) => { const km = readWhole(text); update({ km: km && km < 3_000_000 ? km : undefined }); }} />
      </View>
      <View accessibilityRole="radiogroup" style={styles.fuels}>
        {(Object.keys(fuelLabels) as FuelKind[]).filter((kind) => !known.length || known.includes(kind) || kind === car.fuel || kind === 'lpg').map((kind) => {
          const on = kind === car.fuel;
          return <Pressable key={kind} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { if (on) return; haptics.selection(); update({ fuel: kind }); }}
            style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{t(fuelLabels[kind])}</Text>
          </Pressable>;
        })}
      </View>
    </TravelPanel>

    <TravelPanel style={styles.card}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text style={styles.label}>{t('Karma tüketim')}</Text>
          <Text style={styles.muted}>{car.source ? t(sourceText[car.source]) : t('Genel ortalama')}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Tüketimi azalt')} hitSlop={6} onPress={() => setConsumption(car.consumption - step)} style={styles.stepper}>
          <Ionicons name="remove" size={20} color={travel.pine} />
        </Pressable>
        <View style={styles.value} accessible accessibilityLiveRegion="polite">
          <Text style={styles.valueText}>{number(car.consumption)}</Text>
          <Text style={styles.muted}>{unit + '/100 km'}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Tüketimi artır')} hitSlop={6} onPress={() => setConsumption(car.consumption + step)} style={styles.stepper}>
          <Ionicons name="add" size={20} color={travel.pine} />
        </Pressable>
      </View>
      {answer && answer.car === car.id ? <View style={styles.answer}>
        {answer.low && answer.high ? <Text style={styles.label}>{t('Şehir dışında {low}, şehir içinde {high} {unit}', { low: number(answer.low), high: number(answer.high), unit })}</Text> : null}
        {answer.note ? <Text style={styles.body}>{answer.note}</Text> : null}
        <Text style={styles.muted}>{t('Tahmindir; sürüşe, lastiğe ve yüke göre değişir.')}</Text>
      </View> : null}
      <TravelButton secondary icon="sparkles-outline" title={t('Yapay zekâ ile hesapla')} busy={busy} disabled={!car.brand || !car.model} onPress={askAi} />
      {!car.brand || !car.model ? <Text style={styles.muted}>{t('Önce marka ve modeli yaz.')}</Text> : null}
      <Entry key={'fiyat-' + car.id + car.fuel} label={t('Fiyat (₺/{unit})', { unit })} value={car.price ? number(car.price, 2) : ''} placeholder={t('ör. 47,5')} keyboard="decimal-pad" max={6}
        onCommit={(text) => { const price = readNumber(text); save({ ...car, price: price && price < 1_000 ? price : undefined }); }} />
      {car.price ? <Text style={styles.muted}>{t('100 km yaklaşık {cost} ₺', { cost: number(car.price * car.consumption, 0) })}</Text> : null}
    </TravelPanel>

    <TravelPanel style={styles.card}>
      <Text style={styles.label}>{t('Haritadaki görünüşü')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" contentContainerStyle={styles.chips}>
        {(Object.keys(carBodies) as CarBody[]).map((id) => {
          const on = id === body;
          return <Pressable key={id} accessibilityRole="radio" accessibilityLabel={t(carBodies[id].label)} accessibilityState={{ checked: on }}
            onPress={() => { if (on) return; haptics.selection(); save({ ...car, body: id === bodyOf(car.brand, car.model) ? undefined : id }); }}
            style={({ pressed }) => [styles.body3, on && styles.carOn, pressed && styles.pressed]}>
            <CarArt body={id} color={paintOf(car)} size={76} />
            <Text style={styles.bodyName} numberOfLines={1} adjustsFontSizeToFit>{t(carBodies[id].label)}</Text>
          </Pressable>;
        })}
      </ScrollView>
      <View accessibilityRole="radiogroup" style={styles.colors}>
        {(Object.keys(carColors) as CarColor[]).map((id) => {
          const on = id === (car.color ?? 'mavi');
          return <Pressable key={id} accessibilityRole="radio" accessibilityLabel={t(carColors[id].label)} accessibilityState={{ checked: on }}
            onPress={() => { if (on || plusOnly(plusLooks.carColor(id))) return; haptics.selection(); save({ ...car, color: id }); }} style={[styles.color, on && styles.colorOn]}>
            <View style={[styles.swatch, { backgroundColor: pin(carColors[id].paint) }]} />
            {limited && !on && plusLooks.carColor(id) ? <PlusCorner /> : null}
          </Pressable>;
        })}
      </View>
    </TravelPanel>

    <FuelLog garage={garage} />

    {cars.length > 1 ? <TravelButton secondary icon="trash-outline" title={t('Bu aracı sil')} onPress={() => Alert.alert(t('Araç silinsin mi?'), t('Yakıt defteri de silinir. Geri alınamaz.'), [
      { text: t('Vazgeç'), style: 'cancel' }, { text: t('Sil'), style: 'destructive', onPress: () => remove(car.id) }])} /> : null}
    <Text style={styles.footnote}>{t('Araç bilgileri ve yakıt defteri bu telefonda kalır.')}</Text>
  </View>;
}

function FuelLog({ garage }: { garage: ReturnType<typeof useGarage> }) {
  const { active: car, fills, addFill, removeFill } = garage;
  const mine = fills.filter((fill) => fill.car === car.id);
  const measured = measuredConsumption(mine);
  const [km, setKm] = useState(''), [amount, setAmount] = useState(''), [paid, setPaid] = useState('');
  const [all, setAll] = useState(false);
  const unit = fuelUnits[car.fuel];
  const electric = car.fuel === 'elektrik';
  const ready = readWhole(km) !== undefined && readNumber(amount) !== undefined;
  function add() {
    const at = readWhole(km), used = readNumber(amount);
    if (!at || !used || plusNeeded('fills')) return;
    if (used > 400 || at > 3_000_000) { Alert.alert(t('Değerleri kontrol et'), t('Kilometre ya da miktar çok büyük görünüyor.')); return; }
    if (mine.some((fill) => fill.km === at)) { Alert.alert(t('Bu kilometre kayıtlı'), t('Aynı kilometrede bir dolum zaten var.')); return; }
    Keyboard.dismiss();
    haptics.success();
    countPlus('fills');
    addFill({ car: car.id, at: Date.now(), km: at, amount: used, paid: readNumber(paid) });
    setKm(''); setAmount(''); setPaid('');
  }
  const input = (label: string, value: string, onChange: (text: string) => void, keyboard: KeyboardTypeOptions) => <View style={styles.entry}>
    <Text style={styles.entryLabel} numberOfLines={1}>{label}</Text>
    <TextInput value={value} onChangeText={onChange} accessibilityLabel={label} keyboardType={keyboard} maxLength={10} style={styles.input} />
  </View>;
  return <TravelPanel style={styles.card}>
    <View style={styles.row}>
      <Ionicons name={electric ? 'flash-outline' : 'water-outline'} size={20} color={travel.pine} />
      <Text style={[styles.label, styles.flex]}>{t(electric ? 'Şarj defteri' : 'Yakıt defteri')}</Text>
      {measured ? <Text style={styles.strong}>{number(measured.consumption) + ' ' + unit}</Text> : null}
    </View>
    <Text style={styles.muted}>{measured ? t('{distance} yolda ölçüldü. Rota tahminleri artık bunu kullanıyor.', { distance: formatDistance(measured.distance * 1000) })
      : t(electric ? 'Her şarjda yaz; iki şarjdan sonra aracının gerçek tüketimi çıkar.' : 'Depoyu her doldurduğunda yaz; iki dolumdan sonra aracının gerçek tüketimi çıkar.')}</Text>
    <View style={styles.pair}>
      {input(t('Kilometre'), km, setKm, 'number-pad')}
      {input(unit === 'L' ? t('Litre') : 'kWh', amount, setAmount, 'decimal-pad')}
      {input(t('Tutar ₺'), paid, setPaid, 'decimal-pad')}
    </View>
    <TravelButton secondary icon="add" title={t(electric ? 'Şarjı ekle' : 'Dolumu ekle')} disabled={!ready} onPress={add} />
    <PlusQuota feature="fills" />
    {(all ? mine : mine.slice(0, 4)).map((fill) => <Pressable key={fill.id} accessibilityRole="button" accessibilityHint={t('Sil')} style={({ pressed }) => [styles.fill, pressed && styles.pressed]}
      onPress={() => Alert.alert(t('Kayıt silinsin mi?'), undefined, [{ text: t('Vazgeç'), style: 'cancel' }, { text: t('Sil'), style: 'destructive', onPress: () => removeFill(fill.id) }])}>
      <Text style={[styles.body, styles.flex]} numberOfLines={1}>{new Date(fill.at).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' }) + ' · ' + fill.km.toLocaleString(currentLocale()) + ' km'}</Text>
      <Text style={styles.strong}>{number(fill.amount) + ' ' + unit + (fill.paid ? ' · ' + number(fill.paid, 0) + ' ₺' : '')}</Text>
    </Pressable>)}
    {mine.length > 4 ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setAll((value) => !value); }} hitSlop={8}>
      <Text style={styles.more}>{all ? t('Daha az göster') : t('Hepsini göster')}</Text>
    </Pressable> : null}
  </TravelPanel>;
}

export function GarageSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return <Sheet title={t('Garajım')} visible={visible} onClose={onClose} appearance="minimal" avoidKeyboard>
    <GarageView />
  </Sheet>;
}

const styles = StyleSheet.create({
  stack: { gap: 14 },
  cars: { gap: 9, paddingVertical: 2 },
  car: { width: 112, height: 132, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 8, borderRadius: 24, borderCurve: 'continuous', borderWidth: 1.5, borderColor: travel.line, backgroundColor: travel.surface },
  carOn: { borderColor: travel.accent, backgroundColor: travel.mint },
  carAdd: { borderStyle: 'dashed', gap: 6 },
  body3: { width: 92, alignItems: 'center', paddingTop: 4, paddingBottom: 8, paddingHorizontal: 6, borderRadius: 20, borderCurve: 'continuous', borderWidth: 1.5, borderColor: travel.line, backgroundColor: travel.background },
  bodyName: { maxWidth: '100%', fontSize: 12.5, fontWeight: '700', color: travel.ink },
  carName: { maxWidth: '100%', fontSize: 14, fontWeight: '700', color: travel.ink },
  carDetail: { fontSize: 12.5, fontWeight: '600', color: travel.muted, fontVariant: ['tabular-nums'] },
  card: { padding: 16, gap: 12, borderRadius: 26 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  pair: { flexDirection: 'row', gap: 10 },
  entry: { flex: 1, minWidth: 0, gap: 5 },
  entryLabel: { fontSize: 13, fontWeight: '600', color: travel.muted },
  input: { minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.background, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16, color: travel.ink },
  chips: { gap: 7 },
  fuels: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 19, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  chipOn: { borderColor: travel.pine, backgroundColor: travel.pine },
  chipText: { fontSize: 14, fontWeight: '600', color: travel.ink },
  chipTextOn: { color: travel.inverse },
  label: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: travel.ink },
  muted: { fontSize: 13, lineHeight: 18, color: travel.muted },
  body: { fontSize: 14.5, lineHeight: 20, color: travel.ink },
  strong: { fontSize: 14.5, fontWeight: '700', color: travel.ink, fontVariant: ['tabular-nums'] },
  stepper: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  value: { minWidth: 72, alignItems: 'center' },
  valueText: { fontSize: 25, lineHeight: 30, fontWeight: '800', color: travel.ink, fontVariant: ['tabular-nums'] },
  answer: { gap: 4, padding: 13, borderRadius: 18, backgroundColor: travel.mint },
  colors: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  color: { flex: 1, maxWidth: 46, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 23, borderWidth: 2, borderColor: 'transparent' },
  colorOn: { borderColor: travel.pine },
  swatch: { width: '78%', aspectRatio: 1, borderRadius: 23, borderWidth: 1, borderColor: '#00000022' },
  fill: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, borderTopWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  more: { fontSize: 14, fontWeight: '700', color: travel.pine, textAlign: 'center' },
  footnote: { fontSize: 13, lineHeight: 18, color: travel.muted, textAlign: 'center' },
  pressed: { opacity: 0.65 },
});
