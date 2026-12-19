import { requireOptionalNativeModule } from 'expo';
import { WebView } from 'react-native-webview';
import { useEffect, useState, useMemo } from 'react';
import { Alert, Linking, Text, View } from 'react-native';
import * as Picker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';
import { useDiscovery, type Trip } from '../../context/DiscoveryContext';
import { useSocial } from '../../context/SocialContext';
import { usePremium } from '../../context/PremiumContext';
import { api } from '../../services/social/api';
import { places, getPlaceCoordinates, type Place } from '../../data/places';
import { Button, CityPicker, Copy, Field, Panel, Tabs, styles } from './UI';
import { cents, lira } from './logic';
const labels = {
  route: 'Rotalar',
  video: 'Kısa videolar',
  event: 'Etkinlikler',
  club: 'Topluluklar',
  guide: 'Rehberler',
  shop: 'İşletmeler',
  booking: 'Rezervasyon',
  coupon: 'Kuponlar',
};
type Kind = keyof typeof labels;
type Stop = { name: string; lat: number; lon: number };
type Card = {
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
  payload: { days?: Stop[][]; mime?: string; code?: string; starts?: number };
};
type Result = { rows: Card[]; sandbox: boolean; store: boolean };
const url = '/v1/journey/';
function Video({ uri }: { uri: string }) {
  const { VideoView, useVideoPlayer } = require('expo-video') as typeof import('expo-video');
  const player = useVideoPlayer(uri);
  return (
    <VideoView
      player={player}
      nativeControls
      contentFit="contain"
      style={{ height: 280, backgroundColor: '#151320', borderRadius: 18 }}
    />
  );
}
// The production runtime before ExpoVideo already includes WebView. Avoid loading the
// native player there and never interpolate arbitrary server markup into the player.
function InlineMovie({ src }: { src: string }) {
  const source = useMemo(() => ({
    html: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; media-src data:; style-src &apos;unsafe-inline&apos;">' +
      '<style>body{background:#151320;margin:0}video{height:100vh;width:100%;object-fit:contain}</style>' +
      '<video controls playsinline preload="metadata" src="' + src + '"></video>',
  }), [src]);
  return <WebView source={source} originWhitelist={['*']} javaScriptEnabled={false} allowFileAccess={false}
    scrollEnabled={false} allowsInlineMediaPlayback allowsFullscreenVideo style={{height:280,backgroundColor:'#151320'}} />;
}
function Clip({ card }: { card: Card }) {
  const [path, set] = useState(''),
    [busy, load] = useState(false);
  const task = useMemo(() => new AbortController(), []);
  useEffect(() => () => task.abort(), [task]);
  useEffect(
    () => () => {
      if (path && !path.startsWith('data:')) {
        try {
          new File(path).delete();
        } catch {}
      }
    },
    [path],
  );
  async function open() {
    load(true);
    try {
      const { data } = await api<{ data: string }>(url + 'clip/' + card.id, { timeoutMs: 30000, signal: task.signal });
      if (task.signal.aborted) return;
      const ext = card.payload.mime === 'video/mp4' ? '.mp4' : card.payload.mime === 'video/webm' ? '.webm' : '.mov';
      if (!requireOptionalNativeModule('ExpoVideo')) {
        if (!data || data.length > 5600000 || /[^A-Za-z0-9+/=]/.test(data)) throw new Error('Geçersiz video');
        const mime = ext === '.mov' ? 'video/quicktime' : ext === '.webm' ? 'video/webm' : 'video/mp4';
        set('data:' + mime + ';base64,' + data);
        return;
      }
      const file = new File(Paths.cache, 'journey-' + card.id + '-' + Date.now() + ext);
      file.write(data, { encoding: 'base64' });
      set(file.uri);
    } catch {
      if (!task.signal.aborted) Alert.alert('Video yüklenemedi.');
    } finally {
      load(false);
    }
  }
  if (path.startsWith('data:')) return <InlineMovie src={path} />;
  return path ? (
    <Video uri={path} />
  ) : (
    <Button
      light
      disabled={busy}
      title={busy ? 'Yükleniyor…' : 'Videoyu aç'}
      icon="play-circle-outline"
      onPress={() => void open()}
    />
  );
}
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
  const { active, status: storeStatus } = usePremium();
  const { trips, catalogPlaces, userPlaces, registerPlaces, createTrip, updateTrip } = useDiscovery();
  const kinds: Kind[] = market ? ['route', 'shop', 'coupon', 'booking'] : ['video', 'route', 'club', 'event', 'guide'];
  const [kind, change] = useState<Kind>(kinds[0]);
  const [result, set] = useState<Result>(),
    [msg, report] = useState(''),
    [revision, refresh] = useState(0);
  const [composing, compose] = useState(false),
    [title, name] = useState(''),
    [detail, describe] = useState(''),
    [extra, value] = useState('');
  const [idx, pick] = useState(0),
    [busy, wait] = useState(false),
    [asset, select] = useState<Picker.ImagePickerAsset>();
  useEffect(() => {
    const c = new AbortController();
    set(undefined);
    report('');
    if (status === 'ready')
      void api<Result>(url + 'cards?kind=' + kind + '&city=' + encodeURIComponent(city), { signal: c.signal })
        .then((r) => {
          if (!c.signal.aborted) set(r);
        })
        .catch(() => {
          if (!c.signal.aborted) report('Meydan yüklenemedi. Sunucu bağlantısını kontrol et.');
        });
    return () => c.abort();
  }, [city, kind, revision, status]);
  function clear() {
    compose(false);
    name('');
    describe('');
    value('');
    select(undefined);
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    wait(true);
    try {
      await action();
      refresh((v) => v + 1);
    } catch (e) {
      Alert.alert('İşlem tamamlanamadı', e instanceof Error ? e.message : 'Tekrar dene.');
    } finally {
      wait(false);
    }
  }
  async function video() {
    const result = await Picker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      videoMaxDuration: 30,
      videoQuality: Picker.UIImagePickerControllerQualityType.Medium,
    });
    if (result.canceled) return;
    const a = result.assets[0];
    if (!a.duration || a.duration > 30000 || new File(a.uri).size > 4200000) {
      Alert.alert('En fazla 30 saniye ve 4,2 MB video seç.');
      return;
    }
    select(a);
  }
  async function publish() {
    if (!title.trim()) throw Error('Başlık gerekli.');
    const body: Record<string, unknown> = { kind, city, title, detail };
    if (kind === 'route') {
      const trip = trips[idx];
      if (!trip) throw Error('Bir gezi seç.');
      const days = toDays(trip, [...places, ...catalogPlaces, ...userPlaces]);
      if (!days.flat().length || days.some((d, i) => d.length !== trip.days[i].placeIds.length || d.length > 24))
        throw Error('Her durak için konum gerekli. Gün başına en fazla 24 durak ekle.');
      body.days = days;
      body.price = cents(extra || '0');
      if (body.price == null) throw Error('Fiyatı kontrol et.');
    } else if (kind === 'video') {
      if (!asset) throw Error('Bir video seç.');
      body.mime = asset.mimeType || (asset.uri.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4');
      body.data = await new File(asset.uri).base64();
    } else if (kind === 'event') {
      const starts = Date.parse(extra.trim().replace(' ', 'T') + ':00+03:00');
      if (!Number.isFinite(starts) || starts < Date.now()) throw Error('Gelecekteki bir tarih ve saat yaz.');
      body.starts = starts;
    } else if (kind === 'booking') body.url = extra;
    else if (kind === 'coupon') body.code = extra;
    await api(url + (kind === 'video' ? 'upload' : 'cards'), { method: 'POST', body, timeoutMs: 45000 });
    clear();
  }
  async function purchase(card: Card) {
    if (!result?.store || storeStatus !== 'ready') throw Error('Mağaza bağlantısı hazır değil.');
    const Purchases = (require('react-native-purchases') as typeof import('react-native-purchases')).default;
    const sku = 'orvian_route_' + card.id;
    const [product] = await Purchases.getProducts([sku], Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION);
    if (!product || product.identifier !== sku) throw Error('Bu rota henüz mağazada yayınlanmadı.');
    const info = await Purchases.getCustomerInfo();
    if (!info.allPurchasedProductIdentifiers.includes(sku)) {
      const confirm = await new Promise<boolean>((resolve) =>
        Alert.alert(
          card.title,
          product.priceString + ' · tek seferlik rota satın alımı.',
          [
            { text: 'Vazgeç', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Mağazada devam et', onPress: () => resolve(true) },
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
          description: '@' + card.handle + ' rotası',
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
    updateTrip(id, (t) => ({ ...t, days: list.map((day) => ({ placeIds: day.map((p) => p.id), note: '' })) }));
    Alert.alert('Gezilerime eklendi', card.title);
  }
  const extraLabel =
    kind === 'event'
      ? 'Türkiye saati · YYYY-AA-GG SS:DD'
      : kind === 'coupon'
        ? 'Kupon kodu'
        : kind === 'booking'
          ? 'https:// rezervasyon bağlantısı'
          : kind === 'route'
            ? 'Fiyat (₺) · ücretsizse boş bırak'
            : '';
  function act(c: Card, action: string) {
    void run(async () => {
      const response = await api<{ url?: string }>(url + 'action/' + c.id, {
        method: 'POST',
        body: { kind: action, leave: !!c.mine },
      });
      if (action === 'visit' && response.url) {
        const link = new URL(response.url);
        if (link.protocol !== 'https:') throw Error('Geçersiz bağlantı');
        Alert.alert(
          'Orvian’dan ayrılıyorsun',
          link.hostname + ' açılacak. Rezervasyon yapılırsa Orvian komisyon kazanabilir.',
          [{ text: 'Vazgeç' }, { text: 'Devam et', onPress: () => void Linking.openURL(link.href) }],
        );
      }
    });
  }
  if (status !== 'ready')
    return (
      <Panel title="Gezgin ağı">
        <Copy>Paylaşımları görmek için hesabına bağlan.</Copy>
      </Panel>
    );
  const rows = result?.rows.filter((c) => !(active && c.sponsored));
  return (
    <>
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
      {!result && !msg && <Copy>Yükleniyor…</Copy>}
      <View style={styles.row}>
        <Button light title="Yenile" icon="refresh-outline" disabled={busy} onPress={() => refresh((r) => r + 1)} />
        <Button
          title={composing ? 'Vazgeç' : 'Yeni paylaşım'}
          disabled={!result || busy}
          icon={composing ? 'close-outline' : 'add-outline'}
          onPress={() => (composing ? clear() : compose(true))}
        />
      </View>
      {composing && (
        <Panel title={city + ' · ' + labels[kind]}>
          <Field value={title} onChangeText={name} placeholder={kind === 'guide' ? 'Uzmanlık alanın' : 'Başlık'} />
          <Field multiline placeholder="Kısa açıklama" value={detail} maxLength={400} onChangeText={describe} />
          {kind === 'route' && (
            <>
              <Copy>Durak adları ve koordinatları paylaşılır. Özel notlar ve gezi tarihleri gizli kalır.</Copy>
              <Tabs
                items={trips.map((t, i) => String(i + 1) + ' · ' + t.title)}
                value={idx + 1 + ' · ' + trips[idx]?.title}
                onChange={(v) => pick(parseInt(v) - 1)}
              />
              {!trips.length && <Copy>Önce Geziler’den bir plan oluştur.</Copy>}
            </>
          )}
          {kind === 'video' && (
            <Button
              light
              title={asset ? 'Videoyu değiştir' : 'Video seç · en fazla 30 sn / 4,2 MB'}
              icon="videocam-outline"
              onPress={() => void video().catch(() => Alert.alert('Video açılamadı.'))}
            />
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
            Yayınlanan içerikler topluluğa açıktır. İşletme, fırsat ve ücretli rota başvuruları incelemeden geçer.
          </Copy>
          <Button disabled={busy} title={busy ? 'Gönderiliyor…' : 'Gönder'} onPress={() => void run(publish)} />
        </Panel>
      )}
      {rows?.length === 0 && <Copy>Bu şehirde henüz paylaşım yok.</Copy>}
      {rows?.map((c) => (
        <Panel key={c.id} title={c.title}>
          <Copy>
            {c.name} · @{c.handle}
            {c.approved ? (c.kind === 'shop' ? ' · Doğrulanmış işletme' : '') : ' · İncelemede'}
            {c.sponsored ? ' · Sponsorlu' : ''}
          </Copy>
          {!!c.detail && <Copy>{c.detail}</Copy>}
          {c.owner !== me?.id && ['guide', 'club', 'event', 'shop'].includes(c.kind) && (
            <Button title="Profili incele" icon="person-circle-outline" light onPress={() => openProfile(c.handle)} />
          )}
          {c.kind === 'event' && (
            <Text style={styles.title}>{new Date(c.payload.starts!).toLocaleString('tr-TR')}</Text>
          )}
          {c.kind === 'video' && <Clip card={c} />}
          {c.kind === 'route' &&
            (c.locked ? (
              <>
                <Copy>{lira(c.price)} · Özel rota</Copy>
                {result?.sandbox ? (
                  <Button title="Test erişimi al · ücret alınmaz" disabled={busy} onPress={() => act(c, 'trial')} />
                ) : result?.store ? (
                  <Button
                    disabled={busy || storeStatus !== 'ready'}
                    title="Mağaza fiyatını gör"
                    onPress={() => void run(() => purchase(c))}
                  />
                ) : (
                  <Copy>Satışlar henüz açılmadı.</Copy>
                )}
              </>
            ) : (
              <Button icon="duplicate-outline" title="Gezilerime kopyala" onPress={() => importPlan(c)} />
            ))}
          {['event', 'club'].includes(c.kind) && (
            <Button
              title={(c.mine ? 'Ayrıl' : 'Katıl') + ' · ' + c.participants + ' kişi'}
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
              <Button title="Kuponu al" disabled={busy} onPress={() => act(c, 'redeem')} />
            ))}
          {c.kind === 'booking' && !!c.approved && (
            <Button title="Rezervasyon sitesini gör" disabled={busy} onPress={() => act(c, 'visit')} />
          )}
          {c.owner === me?.id ? (
            <Button
              light
              disabled={busy}
              title="Paylaşımı kaldır"
              onPress={() =>
                Alert.alert('Paylaşım silinsin mi?', c.title, [
                  { text: 'Vazgeç' },
                  {
                    text: 'Sil',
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
              title="Şikâyet et"
              disabled={busy}
              onPress={() =>
                Alert.alert('İçeriği bildir?', c.title, [
                  { text: 'Vazgeç' },
                  { text: 'Bildir', onPress: () => act(c, 'report') },
                ])
              }
            />
          )}
        </Panel>
      ))}
    </>
  );
}
