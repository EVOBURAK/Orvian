import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { KeyboardTypeOptions } from 'react-native';
import { usePremium } from '../../context/PremiumContext';
import { bodyOf, engineSizes, modelFuels, suggestBrands, suggestModels, findBrand } from '../../data/carModels';
import { plusLooks } from '../../data/plus';
import { carBodies, type CarBody } from '../../data/carBodies';
import { newId, useStored } from '../../features/storage';
import { currentLocale, t } from '../../i18n';
import { formatDistance } from '../../i18n/routeUnits';
import type { IconName } from '../../icons';
import { Alert } from '../../services/appAlert';
import { useFuelPrices } from '../../services/fuelPrices';
import { aiEstimate, carColors, carModelName, carName, knowsCar, listEstimate, measuredConsumption, useGarage, type AiEstimate, type Car, type CarColor, type Gearbox } from '../../services/garage';
import { haptics } from '../../services/haptics';
import { dual, pin } from '../../appearance/darkColors';
import { countPlus, openPlus, plusNeeded, plusNeededFor, plusOnly } from '../../services/plusGate';
import { fuelUnits, petrolOf, unitPrice, type FuelKind, type FuelPrices } from '../../services/tripInsights';
import { PlusBadge, PlusCorner } from '../PlusBadge';
import { PlusQuota } from '../PlusBanner';
import { CarArt } from './CarArt';
import { Pressable } from '../Pressable';
import { Sheet } from '../Sheet';
import { TravelButton, TravelPanel, travel } from '../TravelUI';

/*
 * GARAJIM (30 Aralık 2026; 1 Ocak 2027 yeniden): Ayarlar › Garajım sayfası ve rota panelindeki yakıt satırından açılan pencere aynı bileşendir.
 *  - Herkese: aracın adı ve rengi, günün akaryakıt fiyatıyla 100 km'nin tutarı.
 *  - Orvian Plus: marka, model, motor tipi, hacim, vites, tüketim ve gövde. LPG'li araçta gaz ve benzin ayrı hesaplanır.
 * Marka ve model yazılınca tüketim kendiliğinden gelir; "Yapay zekâ ile hesapla" yılı ve motoru da hesaba katar; yakıt
 * defteri doldukça yerini aracın gerçek tüketimi alır. Hesaplar services/garage.ts'te.
 */
export const fuelLabels: Record<FuelKind, string> = { benzin: 'Benzin', dizel: 'Dizel', lpg: 'Benzin + LPG', hibrit: 'Hibrit', elektrik: 'Elektrik' };
const fuelIcons: Record<FuelKind, IconName> = { benzin: 'water-outline', dizel: 'speedometer-outline', lpg: 'flame-outline', hibrit: 'leaf-outline', elektrik: 'flash-outline' };
const fuelDefaults: Record<FuelKind, number> = { benzin: 7, dizel: 5.5, lpg: 9, hibrit: 5, elektrik: 17 };
const gearboxes: Record<Gearbox, string> = { manuel: 'Manuel', otomatik: 'Otomatik' };
const sourceText = { self: 'Senin girdiğin', list: 'Modelinin tahmini', ai: 'Yapay zekâ tahmini', log: 'Yakıt defterinden ölçüldü' } as const;
/** Fiyat tabelası: bültendeki adıyla. */
const pumps: ReadonlyArray<{ id: keyof FuelPrices; label: string }> = [{ id: 'benzin', label: 'Benzin' }, { id: 'dizel', label: 'Motorin' }, { id: 'lpg', label: 'LPG' }];

const number = (value: number, digits = 1) => value.toLocaleString(currentLocale(), { maximumFractionDigits: digits });
const readNumber = (text: string) => { const value = Number(text.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(value) && value > 0 ? value : undefined; };
/** Kilometre ve yıl: yalnız rakamlar ("145.000" yazılsa da 145000). */
const readWhole = (text: string) => Number(text.replace(/\D/g, '')) || undefined;
const paintOf = (car: Car) => carColors[car.color ?? 'mavi'].paint;
const litres = (size: number) => size.toLocaleString(currentLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' L';
const money = (value: number) => number(value, 0) + ' ₺';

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
  // Gönderilen bilgilere motor ve vites de eklendi (1 Ocak 2027): izin yeni metinle bir kez daha sorulur.
  const [aiAllowed, setAiAllowed] = useStored('ai.vehicle.2', false);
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
    if (next.fuel !== car.fuel) Object.assign(next, { price: undefined, ownPrice: undefined, petrol: undefined, ...(next.engine && !engineSizes[next.fuel]?.includes(next.engine) && { engine: undefined }) });
    if (next.brand !== car.brand || next.model !== car.model) next.petrol = undefined;
    const identity = next.brand !== car.brand || next.model !== car.model || next.fuel !== car.fuel;
    if (identity || next.source === 'list') {
      const estimate = listEstimate(next);
      if (estimate !== undefined) Object.assign(next, { consumption: estimate, source: 'list' });
      else if (next.fuel !== car.fuel) Object.assign(next, { consumption: fuelDefaults[next.fuel], source: undefined });
    }
    if (identity || next.engine !== car.engine || next.gearbox !== car.gearbox) setAnswer(undefined);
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
        save({ ...car, consumption: result.consumption, petrol: undefined, source: 'ai' });
      } else {
        const estimate = listEstimate(car);
        if (estimate === undefined) Alert.alert(t('Hesaplanamadı'), t('Bu araç için tahmin bulunamadı. Tüketimi elle girebilirsin.'));
        else save({ ...car, consumption: estimate, petrol: undefined, source: 'list' });
      }
    } catch (error) {
      if (!controller.signal.aborted) Alert.alert(t('Hesaplanamadı'), error instanceof Error ? t(error.message) : t('Biraz sonra tekrar dene.'));
    } finally {
      if (request.current === controller) setBusy(false);
    }
  }
  function askAi() {
    if (aiAllowed) { void calculate(); return; }
    Alert.alert(t('Yapay zekâ hesaplasın mı?'), t('Yalnız marka, model, yıl, motor ve vites bilgisi Orvian sunucusundan yapay zekâ sağlayıcımız Cloudflare’e gönderilir. Kilometren ve adın gönderilmez.'), [
      { text: t('Vazgeç'), style: 'cancel' }, { text: t('Kabul et ve hesapla'), onPress: () => { setAiAllowed(true); void calculate(); } }]);
  }

  const body = car.body ?? bodyOf(car.brand, car.model);
  const step = car.fuel === 'elektrik' ? 1 : 0.5;
  const within = (value: number) => Math.round(Math.max(1, Math.min(60, value)) * 10) / 10;
  const brands = brandDraft !== undefined ? suggestBrands(brandDraft).slice(0, 12) : car.brand ? [] : suggestBrands('').slice(0, 12);
  const brand = findBrand(brandDraft ?? car.brand ?? '');
  const models = brand && (modelDraft !== undefined || !car.model) ? suggestModels(brand, modelDraft ?? '').slice(0, 14) : [];
  const known = modelFuels(car.brand ?? '', car.model ?? '');
  const sizes = body === 'motosiklet' ? undefined : engineSizes[car.fuel];
  const nameOf = (item: Car, index: number) => carName(item) || t('{n}. araç', { n: index + 1 });

  return <View style={styles.stack}>
    <Stage car={car} body={body} name={nameOf(car, cars.indexOf(car))} />

    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cars}>
      {cars.length > 1 ? cars.map((item, index) => {
        const selected = item.id === car.id;
        const name = nameOf(item, index);
        return <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={name}
          onPress={() => { if (selected) return; haptics.selection(); choose(item.id); }} style={({ pressed }) => [styles.car, selected && styles.carOn, pressed && styles.pressed]}>
          <CarArt body={item.body ?? bodyOf(item.brand, item.model)} color={paintOf(item)} size={44} />
          <Text style={styles.carName} numberOfLines={1}>{name}</Text>
        </Pressable>;
      }) : null}
      <Pressable accessibilityRole="button" onPress={addCar} style={({ pressed }) => [styles.car, styles.carAdd, pressed && styles.pressed]}>
        <Ionicons name="add" size={22} color={travel.pine} />
        <Text style={styles.carName}>{t('Araç ekle')}</Text>
        {limited && cars.length > 0 ? <PlusBadge size={16} /> : null}
      </Pressable>
    </ScrollView>

    <TravelPanel style={styles.card}>
      <Entry key={'ad-' + car.id} label={t('Aracının adı')} value={car.name ?? ''} placeholder={carModelName(car) || t('ör. Kırmızı Şimşek')} max={24} onCommit={(text) => save({ ...car, name: text || undefined })} />
      <View accessibilityRole="radiogroup" accessibilityLabel={t('Araç rengi')} style={styles.colors}>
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

    <CostCard car={car} save={save} />

    {limited ? <LockedEngine car={car} /> : <>
      <TravelPanel style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>{t('Motor tipi')}</Text>
        <View accessibilityRole="radiogroup" style={styles.fuels}>
          {(Object.keys(fuelLabels) as FuelKind[]).filter((kind) => !known.length || known.includes(kind) || kind === car.fuel || kind === 'lpg').map((kind) => {
            const on = kind === car.fuel;
            return <Pressable key={kind} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { if (on) return; haptics.selection(); update({ fuel: kind }); }}
              style={({ pressed }) => [styles.fuel, on && styles.fuelOn, pressed && styles.pressed]}>
              <Ionicons name={fuelIcons[kind]} size={20} color={on ? travel.inverse : travel.pine} />
              <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{t(fuelLabels[kind])}</Text>
            </Pressable>;
          })}
        </View>
        <View style={styles.pair}>
          <Entry key={'marka-' + car.id} label={t('Marka')} value={car.brand ?? ''} placeholder="Fiat" onDraft={setBrandDraft}
            onCommit={(text) => { setBrandDraft(undefined); const next = findBrand(text) ?? text; update({ brand: next || undefined, ...(next !== car.brand && { model: undefined }) }); }} />
          <Entry key={'model-' + car.id} label={t('Model')} value={car.model ?? ''} placeholder={models[0] ?? 'Egea'} onDraft={setModelDraft}
            onCommit={(text) => { setModelDraft(undefined); update({ model: text || undefined }); }} />
        </View>
        <Chips items={brands} selected={car.brand} onPress={(item) => { setBrandDraft(undefined); setModelDraft(undefined); update({ brand: item, model: item === car.brand ? car.model : undefined }); }} />
        <Chips items={models} selected={car.model} onPress={(item) => { Keyboard.dismiss(); setBrandDraft(undefined); setModelDraft(undefined); update({ brand, model: item }); }} />
        {sizes ? <View style={styles.field}>
          <Text style={styles.entryLabel}>{t('Motor hacmi')}</Text>
          <Chips items={sizes.map(litres)} selected={car.engine ? litres(car.engine) : undefined}
            onPress={(item) => { const size = sizes.find((value) => litres(value) === item); update({ engine: size === car.engine ? undefined : size }); }} />
        </View> : null}
        {sizes && car.fuel !== 'hibrit' ? <View style={styles.field}>
          <Text style={styles.entryLabel}>{t('Vites')}</Text>
          <Chips items={Object.values(gearboxes).map((label) => t(label))} selected={car.gearbox && t(gearboxes[car.gearbox])}
            onPress={(item) => { const next = (Object.keys(gearboxes) as Gearbox[]).find((id) => t(gearboxes[id]) === item); update({ gearbox: next === car.gearbox ? undefined : next }); }} />
        </View> : null}
        <View style={styles.pair}>
          <Entry key={'yil-' + car.id} label={t('Yıl')} value={car.year ? String(car.year) : ''} placeholder="2021" keyboard="number-pad" max={4}
            onCommit={(text) => { const year = readWhole(text); update({ year: year && year >= 1950 && year <= new Date().getFullYear() + 1 ? year : undefined }); }} />
          <Entry key={'km-' + car.id} label={t('Kilometre')} value={car.km ? car.km.toLocaleString(currentLocale()) : ''} placeholder="85.000" keyboard="number-pad" max={11}
            onCommit={(text) => { const km = readWhole(text); update({ km: km && km < 3_000_000 ? km : undefined }); }} />
        </View>
      </TravelPanel>

      <TravelPanel style={styles.card}>
        <Stepper label={t(car.fuel === 'lpg' ? 'LPG ile tüketim' : 'Karma tüketim')} detail={car.source ? t(sourceText[car.source]) : t('Genel ortalama')} value={car.consumption} unit={fuelUnits[car.fuel]}
          onChange={(way) => save({ ...car, consumption: within(car.consumption + way * step), source: 'self' })} />
        {car.fuel === 'lpg' ? <Stepper label={t('Benzinle tüketim')} detail={t(car.petrol ? 'Senin girdiğin' : 'LPG tüketiminden hesaplandı')} value={petrolOf(car)} unit="L"
          onChange={(way) => save({ ...car, petrol: within(petrolOf(car) + way * step) })} /> : null}
        {answer && answer.car === car.id ? <View style={styles.answer}>
          {answer.low && answer.high ? <Text style={styles.label}>{t('Şehir dışında {low}, şehir içinde {high} {unit}', { low: number(answer.low), high: number(answer.high), unit: fuelUnits[car.fuel] })}</Text> : null}
          {answer.note ? <Text style={styles.body}>{answer.note}</Text> : null}
          <Text style={styles.muted}>{t('Tahmindir; sürüşe, lastiğe ve yüke göre değişir.')}</Text>
        </View> : null}
        <TravelButton secondary icon="sparkles-outline" title={t('Yapay zekâ ile hesapla')} busy={busy} disabled={!car.brand || !car.model} onPress={askAi} />
        {!car.brand || !car.model ? <Text style={styles.muted}>{t('Önce marka ve modeli yaz.')}</Text> : null}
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
      </TravelPanel>
    </>}

    <FuelLog garage={garage} />

    {cars.length > 1 ? <TravelButton secondary icon="trash-outline" title={t('Bu aracı sil')} onPress={() => Alert.alert(t('Araç silinsin mi?'), t('Yakıt defteri de silinir. Geri alınamaz.'), [
      { text: t('Vazgeç'), style: 'cancel' }, { text: t('Sil'), style: 'destructive', onPress: () => remove(car.id) }])} /> : null}
    <Text style={styles.footnote}>{t('Araç bilgileri ve yakıt defteri bu telefonda kalır.')}</Text>
  </View>;
}

/** Araç asfaltta durur: adı, modeli ve motoru. */
function Stage({ car, body, name }: { car: Car; body: CarBody; name: string }) {
  const model = carModelName(car);
  const facts = [car.fuel !== 'benzin' || knowsCar(car) ? t(fuelLabels[car.fuel]) : '', car.engine ? litres(car.engine) : '', car.gearbox ? t(gearboxes[car.gearbox]) : ''].filter(Boolean);
  return <View style={styles.stage}>
    <LinearGradient pointerEvents="none" colors={[pin('#1C5B78'), pin('#0F3A52'), pin('#0A2A3D')]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" style={styles.lane}>{[0, 1, 2, 3, 4].map((index) => <View key={index} style={styles.dash} />)}</View>
    <View style={styles.stageWords}>
      <Text accessibilityRole="header" style={styles.stageName} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>{name}</Text>
      {model && (model !== name || car.year) ? <Text style={styles.stageModel} numberOfLines={1}>{[model !== name && model, car.year].filter(Boolean).join(' · ')}</Text> : null}
      <View style={styles.facts}>{facts.map((fact) => <View key={fact} style={styles.fact}><Text style={styles.factText}>{fact}</Text></View>)}</View>
    </View>
    <CarArt body={body} color={paintOf(car)} size={176} style={styles.stageCar} />
  </View>;
}

/** Günün fiyatıyla 100 km. LPG'li araçta aynı yolun benzinle tutarı da yazar. */
function CostCard({ car, save }: { car: Car; save: (car: Car) => void }) {
  const bulletin = useFuelPrices();
  const prices = bulletin?.prices;
  const electric = car.fuel === 'elektrik', unit = fuelUnits[car.fuel];
  const each = unitPrice(car, prices);
  const cost = each && each * car.consumption;
  const petrol = car.fuel === 'lpg' && prices?.benzin ? prices.benzin * petrolOf(car) : undefined;
  const saved = petrol && cost ? petrol - cost : 0;
  const mine = car.fuel === 'hibrit' ? 'benzin' : car.fuel;
  // Fiyatı kişi yazar: elektrikte, sabitlediyse ve günün fiyatı hiç gelmediyse.
  const typed = electric || car.ownPrice || !prices;
  return <TravelPanel style={styles.card}>
    <View style={styles.costTop}>
      <Text style={[styles.title, styles.flex]}>{t('100 km’de')}</Text>
      <Text style={styles.cost} accessibilityLiveRegion="polite">{cost ? '≈ ' + money(cost) : number(car.consumption) + ' ' + unit}</Text>
    </View>
    {petrol && cost ? <View style={styles.bars}>
      <Bar label={t('LPG ile')} value={cost} most={Math.max(petrol, cost)} on />
      <Bar label={t('Yalnız benzinle')} value={petrol} most={Math.max(petrol, cost)} />
      {saved > 5 ? <Text style={styles.saved}>{t('LPG her 100 km’de {cost} kazandırıyor', { cost: money(saved) })}</Text> : null}
    </View> : <Text style={styles.muted}>{knowsCar(car) ? t('{rate} {unit}/100 km tüketimle', { rate: number(car.consumption), unit }) : t('Ortalama benzinli araca göre: {rate} L/100 km', { rate: number(car.consumption) })}</Text>}
    {prices && !electric ? <>
      <View style={styles.pumps}>
        {pumps.map(({ id, label }) => {
          const price = prices[id], before = bulletin?.week?.[id], on = id === mine || (car.fuel === 'lpg' && id === 'benzin');
          const change = price && before ? Math.round((price - before) * 100) / 100 : 0;
          return price ? <View key={id} accessible accessibilityLabel={t(label) + ' ' + number(price, 2) + ' ₺'} style={[styles.pump, on && styles.pumpOn]}>
            <Text style={styles.pumpName} numberOfLines={1}>{t(label)}</Text>
            <Text style={styles.pumpPrice} numberOfLines={1} adjustsFontSizeToFit>{number(price, 2)}</Text>
            {change ? <Text style={styles.pumpChange}>{(change > 0 ? '▲ ' : '▼ ') + number(Math.abs(change), 2)}</Text> : null}
          </View> : null;
        })}
      </View>
      <Text style={styles.muted}>{t('Türkiye ortalaması, ₺/L · EPDK, {date}', { date: new Date(bulletin!.date + 'T12:00:00').toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long' }) })}
        {bulletin?.week ? ' · ' + t('oklar haftalık değişim') : ''}</Text>
    </> : null}
    {typed ? <Entry key={'fiyat-' + car.id + car.fuel} label={t('Fiyat (₺/{unit})', { unit })} value={car.price ? number(car.price, 2) : ''} placeholder={t('ör. 47,5')} keyboard="decimal-pad" max={6}
      onCommit={(text) => { const price = readNumber(text); save({ ...car, price: price && price < 1_000 ? price : undefined, ownPrice: Boolean(price && car.ownPrice) }); }} /> : null}
    {prices && !electric ? <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { haptics.selection(); save({ ...car, ownPrice: !car.ownPrice, price: car.ownPrice ? undefined : each && Math.round(each * 100) / 100 }); }}>
      <Text style={styles.more}>{t(car.ownPrice ? 'Günün fiyatına dön' : 'Kendi fiyatımı yaz')}</Text>
    </Pressable> : null}
  </TravelPanel>;
}

function Bar({ label, value, most, on }: { label: string; value: number; most: number; on?: boolean }) {
  return <View accessible accessibilityLabel={label + ' ' + money(value)} style={styles.barRow}>
    <View style={styles.row}>
      <Text style={[styles.barLabel, styles.flex]} numberOfLines={1}>{label}</Text>
      <Text style={styles.strong}>{money(value)}</Text>
    </View>
    <View style={styles.track}><View style={[styles.bar, on && styles.barOn, { width: `${Math.max(4, value / most * 100)}%` }]} /></View>
  </View>;
}

function Stepper({ label, detail, value, unit, onChange }: { label: string; detail: string; value: number; unit: string; onChange: (way: 1 | -1) => void }) {
  const press = (way: 1 | -1) => { haptics.selection(); onChange(way); };
  return <View style={styles.row}>
    <View style={styles.flex}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.muted}>{detail}</Text>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Tüketimi azalt')} hitSlop={6} onPress={() => press(-1)} style={styles.stepper}>
      <Ionicons name="remove" size={20} color={travel.pine} />
    </Pressable>
    <View style={styles.value} accessible accessibilityLiveRegion="polite">
      <Text style={styles.valueText}>{number(value)}</Text>
      <Text style={styles.muted}>{unit + '/100 km'}</Text>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Tüketimi artır')} hitSlop={6} onPress={() => press(1)} style={styles.stepper}>
      <Ionicons name="add" size={20} color={travel.pine} />
    </Pressable>
  </View>;
}

/** Ücretsiz hesapta motor bilgilerinin yeri: Plus'ta ne açıldığı. Önceden girilmiş bilgi hesapta kullanılmaya devam eder. */
function LockedEngine({ car }: { car: Car }) {
  const rows: ReadonlyArray<[IconName, string]> = [
    ['construct-outline', 'Motor tipi, hacmi ve vitesinle kendi tüketimin'],
    ['flame-outline', 'LPG’li araçta gaz ve benzin ayrı ayrı'],
    ['car-sport-outline', 'Haritada aracının gerçek gövdesi'],
  ];
  return <TravelPanel style={styles.card}>
    <View style={styles.row}>
      <Text accessibilityRole="header" style={[styles.title, styles.flex]}>{t('Kendi motorunla hesapla')}</Text>
      <PlusBadge size={26} />
    </View>
    {rows.map(([icon, text]) => <View key={text} style={styles.row}>
      <View style={styles.lockIcon}><Ionicons name={icon} size={19} color={travel.pine} /></View>
      <Text style={[styles.body, styles.flex]}>{t(text)}</Text>
    </View>)}
    {knowsCar(car) ? <Text style={styles.muted}>{t('Daha önce yazdığın araç bilgileri duruyor ve hesapta kullanılıyor.')}</Text> : null}
    <TravelButton title={t('Orvian Plus’ı incele')} onPress={() => openPlus('carDetails')} />
  </TravelPanel>;
}

function FuelLog({ garage }: { garage: ReturnType<typeof useGarage> }) {
  const { active: car, fills, addFill, removeFill } = garage;
  const mine = fills.filter((fill) => fill.car === car.id);
  const measured = measuredConsumption(mine);
  const [km, setKm] = useState(''), [amount, setAmount] = useState(''), [paid, setPaid] = useState('');
  const [all, setAll] = useState(false);
  /** LPG'li araçta hangi depo doldu. */
  const [petrol, setPetrol] = useState(false);
  const twoTanks = car.fuel === 'lpg';
  const unit = fuelUnits[car.fuel];
  const electric = car.fuel === 'elektrik';
  const ready = readWhole(km) !== undefined && readNumber(amount) !== undefined;
  function add() {
    const at = readWhole(km), used = readNumber(amount);
    if (!at || !used || plusNeeded('fills')) return;
    if (used > 400 || at > 3_000_000) { Alert.alert(t('Değerleri kontrol et'), t('Kilometre ya da miktar çok büyük görünüyor.')); return; }
    if (mine.some((fill) => fill.km === at && Boolean(fill.petrol) === (twoTanks && petrol))) { Alert.alert(t('Bu kilometre kayıtlı'), t('Aynı kilometrede bir dolum zaten var.')); return; }
    Keyboard.dismiss();
    haptics.success();
    countPlus('fills');
    addFill({ car: car.id, at: Date.now(), km: at, amount: used, paid: readNumber(paid), ...(twoTanks && petrol && { petrol: true }) });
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
      : t(electric ? 'Her şarjda yaz; iki şarjdan sonra aracının gerçek tüketimi çıkar.' : twoTanks ? 'LPG deposunu her doldurduğunda yaz; iki dolumdan sonra gerçek tüketimin çıkar.' : 'Depoyu her doldurduğunda yaz; iki dolumdan sonra aracının gerçek tüketimi çıkar.')}</Text>
    {twoTanks ? <Chips items={['LPG', t('Benzin')]} selected={petrol ? t('Benzin') : 'LPG'} onPress={(item) => setPetrol(item !== 'LPG')} /> : null}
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
      <Text style={styles.strong}>{(twoTanks ? (fill.petrol ? t('Benzin') : 'LPG') + ' · ' : '') + number(fill.amount) + ' ' + unit + (fill.paid ? ' · ' + number(fill.paid, 0) + ' ₺' : '')}</Text>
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
  stage: { height: 188, borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', justifyContent: 'center' },
  lane: { position: 'absolute', end: 158, top: -14, bottom: -14, justifyContent: 'space-between', opacity: 0.5 },
  dash: { width: 4, height: 28, borderRadius: 2, backgroundColor: pin('#FFFFFF66') },
  stageWords: { paddingStart: 20, paddingEnd: 176, gap: 4 },
  stageName: { color: pin('#FFFFFF'), fontSize: 26, lineHeight: 31, fontWeight: '800', letterSpacing: -0.6 },
  stageModel: { color: pin('#CFE4EE'), fontSize: 15, lineHeight: 20, fontWeight: '600' },
  stageCar: { position: 'absolute', end: 0, top: 6 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  fact: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 11, backgroundColor: pin('#FFFFFF26') },
  factText: { color: pin('#FFFFFF'), fontSize: 13, lineHeight: 17, fontWeight: '700' },
  car: { minHeight: 52, maxWidth: 210, flexDirection: 'row', alignItems: 'center', gap: 6, paddingStart: 6, paddingEnd: 14, borderRadius: 26, borderCurve: 'continuous', borderWidth: 1.5, borderColor: travel.line, backgroundColor: travel.surface },
  carOn: { borderColor: travel.accent, backgroundColor: travel.mint },
  carAdd: { borderStyle: 'dashed', gap: 6, paddingStart: 14 },
  body3: { width: 92, alignItems: 'center', paddingTop: 4, paddingBottom: 8, paddingHorizontal: 6, borderRadius: 20, borderCurve: 'continuous', borderWidth: 1.5, borderColor: travel.line, backgroundColor: travel.background },
  bodyName: { maxWidth: '100%', fontSize: 12.5, fontWeight: '700', color: travel.ink },
  carName: { flexShrink: 1, fontSize: 14.5, fontWeight: '700', color: travel.ink },
  card: { padding: 16, gap: 12, borderRadius: 26 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  pair: { flexDirection: 'row', gap: 10 },
  entry: { flex: 1, minWidth: 0, gap: 5 },
  entryLabel: { fontSize: 13, fontWeight: '600', color: travel.muted },
  input: { minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.background, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16, color: travel.ink },
  chips: { gap: 7 },
  fuels: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fuel: { flexGrow: 1, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 14, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1.5, borderColor: travel.line, backgroundColor: travel.surface },
  fuelOn: { borderColor: travel.pine, backgroundColor: travel.pine },
  field: { gap: 6 },
  title: { fontSize: 18, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3, color: travel.ink },
  costTop: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  cost: { fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8, color: travel.ink, fontVariant: ['tabular-nums'] },
  bars: { gap: 10 },
  barRow: { gap: 5 },
  barLabel: { fontSize: 14.5, lineHeight: 19, fontWeight: '600', color: travel.ink },
  track: { height: 10, borderRadius: 5, backgroundColor: travel.subtle, overflow: 'hidden' },
  bar: { height: 10, borderRadius: 5, backgroundColor: pin('#F0A23A') },
  barOn: { backgroundColor: pin('#1FA971') },
  saved: { fontSize: 14.5, lineHeight: 20, fontWeight: '700', color: dual('#12734C', '#5BD8A2') },
  pumps: { flexDirection: 'row', gap: 8 },
  pump: { flex: 1, minWidth: 0, gap: 1, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1.5, borderColor: travel.line, backgroundColor: travel.background },
  pumpOn: { borderColor: travel.accent, backgroundColor: travel.mint },
  pumpName: { fontSize: 13, lineHeight: 17, fontWeight: '600', color: travel.muted },
  pumpPrice: { fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4, color: travel.ink, fontVariant: ['tabular-nums'] },
  pumpChange: { fontSize: 12.5, lineHeight: 16, fontWeight: '600', color: travel.muted, fontVariant: ['tabular-nums'] },
  lockIcon: { width: 36, height: 36, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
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
