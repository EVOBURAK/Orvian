import { t, tx, tn, currentLocale } from '../../i18n';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { ScrollView, StyleSheet } from 'react-native';
import { Pressable } from '../../components/Pressable';
import { CartoonIcon } from '../../components/CartoonIcon';
import { journal } from '../../components/TravelCanvas';
import type { IconName } from '../../icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { useDiscovery, type Trip } from '../../context/DiscoveryContext';
import { SignInPrompt } from '../../components/account/SignInPrompt';
import { useSocial } from '../../context/SocialContext';
import { usePremium } from '../../context/PremiumContext';
import { api } from '../../services/social/api';
import { places, getPlaceCoordinates, type Place } from '../../data/places';
import { Button, CityPicker, Copy, Field, Panel, Tabs, styles } from './UI';
import { localLira } from '../../i18n/routeUnits';
import { cents } from './logic';
const labels = {
  route: 'Rotalar',
  event: 'Etkinlikler',
  club: 'Topluluklar',
  guide: 'Rehberler',
  shop: 'İşletmeler',
  booking: 'Rezervasyon',
  coupon: 'Kuponlar',
};
type Kind = keyof typeof labels;
type Stop = { name: string; lat: number; lon: number };
export type Card = {
  id: string;
  kind: Kind;
  title: string;
  city: string;
  detail: string;
  owner: string;
  handle: string;
  name: string;
  approved: number;
  sponsored: number;
  participants: number;
  mine: number;
  locked: boolean;
  price: number;
  payload: { days?: Stop[][]; code?: string; starts?: number };
  created?: number;
};
type Result = { rows: Card[]; sandbox: boolean; store: boolean };
const url = '/v1/journey/';
function toDays(trip: Trip, catalog: Place[]) {
  const all = new Map(catalog.map((p) => [p.id, p]));
  return trip.days.map((day) =>
    day.placeIds.flatMap((id) => {
      const place = all.get(id),
        p = place && getPlaceCoordinates(place);
      return p && place ? [{ name: place.name, lat: p.latitude, lon: p.longitude }] : [];
    }),
  );
}
/** Gezi araçlarındaki pano: seçilen ildeki rotalar, etkinlikler, rehberler ve pazar. */
export function Community({
  city,
  setCity,
  market,
  openProfile,
}: {
  city: string;
  openProfile: (handle: string) => void;
  setCity: (c: string) => void;
  market: boolean;
}) {
  const { me, status } = useSocial();
  const { active, sold, status: storeStatus } = usePremium();
  const { trips, catalogPlaces, userPlaces, registerPlaces, createTrip, updateTrip } = useDiscovery();
  const kinds: Kind[] = market ? ['route', 'shop', 'coupon', 'booking'] : ['route', 'club', 'event', 'guide'];
  const [editingCity, editCity] = useState(false);
  const [kind, change] = useState<Kind>(kinds[0]);
  const [result, set] = useState<Result>(),
    [msg, report] = useState(''),
    [revision, refresh] = useState(0);
  const [composing, compose] = useState(false),
    [title, name] = useState(''),
    [detail, describe] = useState(''),
    [extra, value] = useState('');
  const [idx, pick] = useState(0),
    [busy, wait] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    set(undefined);
    report('');
    if (status === 'ready' && city)
      void api<Result>(url + 'cards?kind=' + kind + '&city=' + encodeURIComponent(city), { signal: c.signal })
        .then((r) => {
          if (!c.signal.aborted) set(r);
        })
        .catch(() => {
          if (!c.signal.aborted) report(t('Paylaşımlar yüklenemedi. Sunucu bağlantısını kontrol et.'));
        });
    return () => c.abort();
  }, [city, kind, revision, status]);
  function clear() {
    compose(false);
    name('');
    describe('');
    value('');
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    wait(true);
    try {
      await action();
      refresh((v) => v + 1);
    } catch (e) {
      Alert.alert(t('İşlem tamamlanamadı'), e instanceof Error ? tx(e.message) : t('Tekrar dene.'));
    } finally {
      wait(false);
    }
  }
  async function publish() {
    if (!title.trim()) throw Error(t('Başlık gerekli.'));
    const body: Record<string, unknown> = { kind, city, title, detail };
    if (kind === 'route') {
      const trip = trips[idx];
      if (!trip) throw Error(t('Bir gezi seç.'));
      const days = toDays(trip, [...places, ...catalogPlaces, ...userPlaces]);
      if (!days.flat().length || days.some((d, i) => d.length !== trip.days[i].placeIds.length || d.length > 24))
        throw Error(t('Her durak için konum gerekli. Gün başına en fazla 24 durak ekle.'));
      body.days = days;
      body.price = cents(extra || '0');
      if (body.price == null) throw Error(t('Fiyatı kontrol et.'));
    } else if (kind === 'event') {
      const starts = Date.parse(extra.trim().replace(' ', 'T') + ':00+03:00');
      if (!Number.isFinite(starts) || starts < Date.now()) throw Error(t('Gelecekteki bir tarih ve saat yaz.'));
      body.starts = starts;
    } else if (kind === 'booking') body.url = extra;
    else if (kind === 'coupon') body.code = extra;
    await api(url + 'cards', { method: 'POST', body, timeoutMs: 45000 });
    clear();
  }
  async function purchase(card: Card) {
    if (!result?.store || storeStatus !== 'ready') throw Error(t('Mağaza bağlantısı hazır değil.'));
    const Purchases = (require('react-native-purchases') as typeof import('react-native-purchases')).default;
    const sku = 'orvian_route_' + card.id;
    const [product] = await Purchases.getProducts([sku], Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION);
    if (!product || product.identifier !== sku) throw Error(t('Bu rota henüz mağazada yayınlanmadı.'));
    const info = await Purchases.getCustomerInfo();
    if (!info.allPurchasedProductIdentifiers.includes(sku)) {
      const confirm = await new Promise<boolean>((resolve) =>
        Alert.alert(
          card.title,
          t('{price} · tek seferlik rota satın alımı.', { price: product.priceString }),
          [
            { text: t('Vazgeç'), style: 'cancel', onPress: () => resolve(false) },
            { text: t('Mağazada devam et'), onPress: () => resolve(true) },
          ],
          { cancelable: false },
        ),
      );
      if (!confirm) return;
      try {
        await Purchases.purchaseStoreProduct(product);
      } catch (e) {
        if ((e as { userCancelled?: boolean }).userCancelled) return;
        throw e;
      }
    }
    await api(url + 'action/' + card.id, { method: 'POST', body: { kind: 'purchase' } });
  }
  function importPlan(card: Card) {
    const days = card.payload.days;
    if (!days || card.locked) return;
    const list = days.map((day, d) =>
      day.map(
        (s, i): Place => ({
          id: 'journey-' + card.id + '-' + d + '-' + i,
          name: s.name,
          region: card.city,
          regionKeys: [card.city],
          district: '',
          country: 'Türkiye',
          category: 'Manzara',
          kind: 'Keşif adayı',
          duration: '',
          description: t('@{handle} rotası', { handle: card.handle }),
          verificationLabel: 'Gezgin paylaşımı',
          coordinateLabel: s.lat.toFixed(6) + ', ' + s.lon.toFixed(6),
          icon: 'location-outline',
          color: '#6640BC',
          mapX: 0,
          mapY: 0,
          worldX: 0,
          worldY: 0,
        }),
      ),
    );
    registerPlaces(list.flat());
    const today = new Date();
    const id = createTrip({
      title: card.title,
      destination: card.city,
      dayCount: days.length,
      startDate: new Date(+today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
      color: '#6747B1',
    });
    updateTrip(id, (trip) => ({ ...trip, days: list.map((day) => ({ placeIds: day.map((p) => p.id), note: '' })) }));
    Alert.alert(t('Gezilerime eklendi'), card.title);
  }
  const extraLabel =
    kind === 'event'
      ? t('Türkiye saati · YYYY-AA-GG SS:DD')
      : kind === 'coupon'
        ? t('Kupon kodu')
        : kind === 'booking'
          ? t('https:// rezervasyon bağlantısı')
          : kind === 'route' && sold
            ? t('Fiyat (₺) · ücretsizse boş bırak')
            : '';
  function act(c: Card, action: string) {
    void run(async () => {
      const response = await api<{ url?: string }>(url + 'action/' + c.id, {
        method: 'POST',
        body: { kind: action, leave: !!c.mine },
      });
      if (action === 'visit' && response.url) {
        const link = new URL(response.url);
        if (link.protocol !== 'https:') throw Error(t('Geçersiz bağlantı'));
        Alert.alert(
          t('Orvian’dan ayrılıyorsun'),
          t('{site} açılacak. Rezervasyon yapılırsa Orvian komisyon kazanabilir.', { site: link.hostname }),
          [{ text: t('Vazgeç') }, { text: t('Devam et'), onPress: () => void Linking.openURL(link.href) }],
        );
      }
    });
  }
  if (status === 'guest')
    return <SignInPrompt icon="people-outline" title={t('Gezgin ağına katıl')} detail={t('Gezginlerin paylaşımlarını görmek ve katılmak için hesabınla giriş yap.')} />;
  if (status !== 'ready')
    return (
      <Panel title={t('Gezgin ağı')}>
        <Copy>{t('Paylaşımları görmek için hesabına bağlan.')}</Copy>
      </Panel>
    );
  if (!city) return <Panel title={t('Şehir seç')}>
    <Copy>{t('Paylaşımları görmek için bir şehir seç.')}</Copy>
    <CityPicker city="" onChange={setCity} />
  </Panel>;
  // Satış yoksa ücretli rotalar da listelenmez: açılamayan bir satın alma gösterilmez.
  const rows = result?.rows.filter((c) => !(active && c.sponsored) && (sold || !c.locked));
  return (
    <>
      {market ? <>
      <CityPicker
        city={city}
        onChange={(v) => {
          setCity(v);
          clear();
        }}
      />
      <Tabs
        items={kinds.map((k) => labels[k])}
        value={labels[kind]}
        onChange={(v) => {
          change(kinds.find((k) => labels[k] === v)!);
          clear();
        }}
      />
      {!!msg && <Copy>{msg}</Copy>}
      {!result && !msg && <Copy>{t('Yükleniyor…')}</Copy>}
      <View style={styles.row}>
        <Button light title={t('Yenile')} icon="refresh-outline" disabled={busy} onPress={() => refresh((r) => r + 1)} />
        <Button
          title={composing ? t('Vazgeç') : t('Yeni paylaşım')}
          disabled={!result || busy}
          icon={composing ? 'close-outline' : 'add-outline'}
          onPress={() => (composing ? clear() : compose(true))}
        />
      </View>
      </> : <>
        <View style={board.toolbar}>
          <Pressable accessibilityRole="button" accessibilityState={{expanded:editingCity}} accessibilityLabel={t('Şehir seç')+', '+city}
            onPress={()=>editCity(v=>!v)} disabled={busy} style={board.location}>
            <Ionicons name="location-outline" size={21} color={journal.accent}/>
            <Text numberOfLines={1} style={board.name}>{city}</Text>
            <Ionicons name={editingCity?'chevron-up':'chevron-down'} size={16} color={journal.ink}/>
          </Pressable>
          <View style={{flex:1}}/>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Yenile')} style={board.reload}
            disabled={busy} onPress={()=>refresh(v=>v+1)}>
            <Ionicons name="refresh-outline" size={19} color={journal.ink}/>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t(composing?'Vazgeç':'Yeni paylaşım')}
            style={[board.add,(!result||busy)&&!composing && {opacity:.55}]}
            disabled={busy || (!result&&!composing)} onPress={()=>composing?clear():compose(true)}>
            <Ionicons name={composing?'close':'add'} size={19} color="white"/>
            <Text style={board.addText}>{t(composing?'Vazgeç':'Paylaş')}</Text>
          </Pressable>
        </View>
        {editingCity && <CityPicker city={city} onChange={v=>{setCity(v);editCity(false);}}/>}
        <ScrollView horizontal accessibilityRole="tablist" showsHorizontalScrollIndicator={false}
          contentContainerStyle={board.chips} keyboardShouldPersistTaps="handled">
          {kinds.map(k=><Pressable key={k} accessibilityRole="tab" accessibilityState={{selected:kind===k}} disabled={busy}
            onPress={()=>{if (k!==kind){change(k);clear();}}} style={[board.chip,k===kind && board.active]}>
            <Ionicons name={topicIcons[k] ?? 'albums-outline'} size={17} color={k===kind?journal.accent:journal.muted}/>
            <Text style={[board.chipText,k===kind&&{color:journal.accent}]}>{t(labels[k])}</Text>
          </Pressable>)}
        </ScrollView>
        {!!msg && <Text style={board.notice}>{t(msg)}</Text>}
        {!result&&!msg&&<ActivityIndicator color={journal.accent}/>}
      </>}
      {composing && (
        <Panel title={city + ' · ' + t(labels[kind])}>
          <Field value={title} onChangeText={name} placeholder={kind === 'guide' ? t('Uzmanlık alanın') : t('Başlık')} />
          <Field multiline placeholder={t('Kısa açıklama')} value={detail} maxLength={400} onChangeText={describe} />
          {kind === 'route' && (
            <>
              <Copy>{t('Durak adları ve koordinatları paylaşılır. Özel notlar ve gezi tarihleri gizli kalır.')}</Copy>
              <Tabs
                items={trips.map((t, i) => String(i + 1) + ' · ' + t.title)}
                value={idx + 1 + ' · ' + trips[idx]?.title}
                onChange={(v) => pick(parseInt(v) - 1)}
              />
              {!trips.length && <Copy>{t('Önce Geziler’den bir plan oluştur.')}</Copy>}
            </>
          )}
          {!!extraLabel && (
            <Field
              value={extra}
              onChangeText={value}
              placeholder={extraLabel}
              autoCapitalize="none"
              maxLength={kind === 'booking' ? 512 : 60}
            />
          )}
          <Copy>
            {t(sold ? 'Yayınlanan içerikler topluluğa açıktır. İşletme, fırsat ve ücretli rota başvuruları incelemeden geçer.'
              : 'Yayınlanan içerikler topluluğa açıktır. İşletme ve fırsat başvuruları incelemeden geçer.')}
          </Copy>
          <Button disabled={busy} title={busy ? t('Gönderiliyor…') : t('Gönder')} onPress={() => void run(publish)} />
        </Panel>
      )}
      {rows?.length===0 && !composing && <View style={board.empty}>
        <CartoonIcon name={kind==='route'?'route':kind==='guide'?'compass':'globe'} size={66}/>
        <Text style={board.emptyTitle}>{city} · {t(labels[kind])}</Text>
        <Text style={board.notice}>{t('Bu şehirde henüz paylaşım yok.')}</Text>
      </View>}
      {rows?.map((c) => (
        <Panel key={c.id} title={c.title}>
          <Pressable accessibilityRole="button" disabled={!c.handle || me?.id===c.owner}
            onPress={()=>openProfile(c.handle)} style={board.person}>
            <View style={board.avatar}><Text style={board.initial}>{c.name?.slice(0,1).toLocaleUpperCase('tr')}</Text></View>
            <View style={{flex:1}}>
              <Text style={board.byline}>{c.name}{c.handle?' · @'+c.handle:''}</Text>
              <Text style={board.caption}>{[c.city,c.approved?(c.kind==='shop'?t('Doğrulanmış işletme'):''):t('İncelemede'),
                c.sponsored?t('Sponsorlu'):''].filter(Boolean).join(' · ')}</Text>
            </View>
            {!!c.handle && me?.id!==c.owner && <Ionicons name="chevron-forward" size={18} color={journal.accent}/>}
          </Pressable>
          {!!c.detail && <Copy>{c.detail}</Copy>}
          {c.kind === 'event' && (
            <Text style={styles.title}>{new Date(c.payload.starts!).toLocaleString(currentLocale())}</Text>
          )}
          {c.kind === 'route' &&
            (c.locked ? (
              <>
                <Copy>{localLira(c.price)} · {t('Özel rota')}</Copy>
                {result?.sandbox ? (
                  <Button title={t('Test erişimi al · ücret alınmaz')} disabled={busy} onPress={() => act(c, 'trial')} />
                ) : result?.store ? (
                  <Button
                    disabled={busy || storeStatus !== 'ready'}
                    title={t('Mağaza fiyatını gör')}
                    onPress={() => void run(() => purchase(c))}
                  />
                ) : (
                  <Copy>{t('Satışlar henüz açılmadı.')}</Copy>
                )}
              </>
            ) : (
              <Button icon="duplicate-outline" title={t('Gezilerime kopyala')} onPress={() => importPlan(c)} />
            ))}
          {['event', 'club'].includes(c.kind) && (
            <Button
              title={(c.mine ? t('Ayrıl') : t('Katıl')) + ' · ' + tn('{n} kişi', c.participants)}
              disabled={busy}
              onPress={() => act(c, 'join')}
            />
          )}
          {c.kind === 'coupon' &&
            !!c.approved &&
            (c.payload.code ? (
              <Text selectable style={styles.title}>
                {c.payload.code}
              </Text>
            ) : (
              <Button title={t('Kuponu al')} disabled={busy} onPress={() => act(c, 'redeem')} />
            ))}
          {c.kind === 'booking' && !!c.approved && (
            <Button title={t('Rezervasyon sitesini gör')} disabled={busy} onPress={() => act(c, 'visit')} />
          )}
          {c.owner === me?.id ? (
            <Button
              light
              disabled={busy}
              title={t('Paylaşımı kaldır')}
              onPress={() =>
                Alert.alert(t('Paylaşım silinsin mi?'), c.title, [
                  { text: t('Vazgeç') },
                  {
                    text: t('Sil'),
                    style: 'destructive',
                    onPress: () =>
                      void run(async () => {
                        await api(url + 'cards/' + c.id, { method: 'DELETE' });
                      }),
                  },
                ])
              }
            />
          ) : (
            <Button
              light
              title={t('Şikâyet et')}
              disabled={busy}
              onPress={() =>
                Alert.alert(t('İçeriği bildir?'), c.title, [
                  { text: t('Vazgeç') },
                  { text: t('Bildir'), onPress: () => act(c, 'report') },
                ])
              }
            />
          )}
        </Panel>
      ))}
    </>
  );
}

const topicIcons:Partial<Record<Kind,IconName>>={
  route:'git-network-outline',club:'people-outline',event:'calendar-outline',guide:'compass-outline',
};
const board = StyleSheet.create({
  toolbar:{flexDirection:'row',alignItems:'center',gap:7,flexWrap:'wrap'},
  location:{flexDirection:'row',gap:5,alignItems:'center',paddingHorizontal:12,minHeight:46,borderRadius:23,backgroundColor:'white',maxWidth:'52%'},
  name:{color:journal.ink,fontSize:17,fontWeight:'800',flexShrink:1},
  add:{flexDirection:'row',alignItems:'center',justifyContent:'center',minHeight:44,gap:4,paddingHorizontal:14,borderRadius:23,backgroundColor:journal.accent},
  addText:{color:'white',fontWeight:'800',fontSize:15},
  reload:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:'white'},
  chips:{gap:7},
  chip:{flexDirection:'row',gap:6,alignItems:'center',minHeight:44,paddingHorizontal:13,borderRadius:18,backgroundColor:'white'},
  active:{backgroundColor:journal.mist},
  chipText:{fontSize:14,fontWeight:'700',color:journal.muted},
  empty:{alignItems:'center',justifyContent:'center',padding:26,gap:10,borderRadius:26,backgroundColor:'#FFFFFFBC'},
  emptyTitle:{color:journal.ink,fontSize:19,fontWeight:'800',textAlign:'center'},
  notice:{color:journal.muted,textAlign:'center',fontSize:15},
  person:{gap:10,flexDirection:'row',alignItems:'center',minHeight:46},
  avatar:{backgroundColor:journal.mist,borderRadius:21,width:42,height:42,alignItems:'center',justifyContent:'center'},
  initial:{color:journal.accent,fontWeight:'800',fontSize:18},
  byline:{color:journal.ink,fontWeight:'700',fontSize:15},
  caption:{color:journal.muted,fontSize:13,marginTop:3},
});
