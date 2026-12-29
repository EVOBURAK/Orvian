import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import * as Location from 'expo-location';
import { SignInPrompt } from '../../components/account/SignInPrompt';
import { useSocial } from '../../context/SocialContext';
import { currentLocale, t, tType, tx } from '../../i18n';
import { localLira } from '../../i18n/routeUnits';
import { useDiscovery, type Trip } from '../../context/DiscoveryContext';
import { api } from '../../services/social/api';
import { newId, useStored } from '../storage';
import { Button, Copy, Field, Panel, Tabs } from './UI';
import { cents, settle, type Expense } from './logic';
type Row = Expense & { id: string };
type Share = { sender: string; name: string; lat: number; lon: number; updated: number; expires: number };
const endpoint = '/v1/journey/location';
export function LocationSharing() {
  const { friends, status } = useSocial();
  const [active, set] = useState(''),
    [rows, receive] = useState<Share[]>([]),
    [msg, info] = useState('');
  const [tick, clock] = useState(Date.now());
  const session = useRef<{ key?: string; sub?: Location.LocationSubscription; expires: number } | null>(null);
  const stop = useCallback(() => {
    const s = session.current;
    session.current = null;
    s?.sub?.remove();
    set('');
    if (s?.key)
      void api(endpoint + '/' + s.key, { method: 'DELETE' }).catch(() =>
        info(t('Gönderim durdu. Son nokta en geç 90 saniyede görünümden kalkar.')),
      );
  }, []);
  useEffect(() => {
    const c = new AbortController();
    const refresh = () => {
      clock(Date.now());
      if (session.current && session.current.expires <= Date.now()) {
        stop();
        info(t('Paylaşım süresi doldu.'));
      }
      if (status === 'ready' && AppState.currentState === 'active')
        void api<{ rows: Share[] }>(endpoint, { signal: c.signal, timeoutMs: 7000 })
          .then((v) => receive(v.rows))
          .catch(() => receive([]));
    };
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') {
        stop();
        receive([]);
      } else if (s === 'active') refresh();
    });
    const timer = setInterval(refresh, 10000);
    refresh();
    return () => {
      c.abort();
      clearInterval(timer);
      sub.remove();
      stop();
    };
  }, [status, stop]);
  async function start(recipient: string) {
    if (session.current) return;
    const current: { key?: string; sub?: Location.LocationSubscription; expires: number } = {
      expires: Date.now() + 900000,
    };
    session.current = current;
    set(recipient);
    info(t('Konum izni bekleniyor…'));
    try {
      if (!(await Location.requestForegroundPermissionsAsync()).granted) throw Error(t('Konum izni gerekli.'));
      if (session.current !== current) return;
      const { key } = await api<{ key: string }>(endpoint, { method: 'POST', body: { recipient } });
      if (session.current !== current) {
        void api(endpoint + '/' + key, { method: 'DELETE' }).catch(() => {});
        return;
      }
      current.key = key;
      info(t('Konum belirleniyor…'));
      let busy = false,
        last = 0;
      const send = async () => {
        if (busy || Date.now() - last < 9500 || session.current !== current || AppState.currentState !== 'active')
          return;
        if (Date.now() >= current.expires) {
          stop();
          return;
        }
        busy = true;
        last = Date.now();
        try {
          const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          if (session.current !== current || AppState.currentState !== 'active') return;
          await api(endpoint + '/' + key, {
            method: 'POST',
            body: { recipient, lat: coords.latitude, lon: coords.longitude },
          });
          if (session.current === current) info(t('Son gönderim') + ' · ' + new Date().toLocaleTimeString(currentLocale()));
        } catch {
          if (session.current === current) {
            stop();
            info(t('Konum gönderilemedi. Paylaşım durduruldu.'));
          }
        } finally {
          busy = false;
        }
      };
      const timer = setInterval(() => void send(), 20000);
      current.sub = { remove: () => clearInterval(timer) };
      void send();
    } catch (e) {
      if (session.current === current) {
        stop();
        info(e instanceof Error ? tx(e.message) : t('Paylaşım başlatılamadı.'));
      }
    }
  }
  return (
    <>
      <Panel title={t('15 dakika · tek arkadaş')}>
        <Copy>
          {t('Konumun yaklaşık 20 saniyede bir güncellenir. Bu sayfadan ayrıldığında veya uygulama arka plana geçtiğinde gönderim durur.')}
        </Copy>
        {status === 'guest' ? (
          <SignInPrompt bare icon="people-outline" title={t('Konumunu bir arkadaşınla paylaş')} detail={t('Paylaşmak için hesabınla giriş yap.')} />
        ) : status !== 'ready' ? (
          <Copy>{t('Paylaşmak için hesabına bağlan.')}</Copy>
        ) : active ? (
          <Button
            icon="stop-circle-outline"
            title={t('Durdur') + ' · ' + (friends.find((f) => f.id === active)?.name ?? tType('Paylaşım'))}
            onPress={() => {
              stop();
              info(t('Gönderim durdu.'));
            }}
          />
        ) : friends.length ? (
          friends.map((f) => (
            <Button
              light
              key={f.id}
              icon="person-outline"
              title={f.name + ' · @' + f.handle}
              onPress={() =>
                Alert.alert(t('{name} ile konumunu paylaş?', { name: f.name }), t('Bu arkadaşın konumunu 15 dakika boyunca görebilir.'), [
                  { text: t('Vazgeç') },
                  { text: t('Paylaş'), onPress: () => void start(f.id) },
                ])
              }
            />
          ))
        ) : (
          <Copy>{t('Önce bir arkadaş ekle.')}</Copy>
        )}
        {!!msg && <Copy>{msg}</Copy>}
      </Panel>
      <Panel title={t('Seninle paylaşılanlar')}>
        {!rows.length && <Copy>{t('Şu an açık paylaşım yok.')}</Copy>}
        {rows
          .filter((r) => r.expires > tick && r.updated > tick - 90000)
          .map((r) => (
            <Button
              light
              key={r.sender}
              title={r.name + ' · ' + new Date(r.updated).toLocaleTimeString(currentLocale())}
              icon="map-outline"
              onPress={() =>
                Alert.alert(t('Haritada aç'), t('Konum Apple Haritalar veya Google Haritalar ile açılacak.'), [
                  { text: t('Vazgeç') },
                  {
                    text: t('Aç'),
                    onPress: () =>
                      void Linking.openURL(
                        (Platform.OS === 'ios'
                          ? 'https://maps.apple.com/?q='
                          : 'https://www.google.com/maps/search/?api=1&query=') +
                          r.lat +
                          ',' +
                          r.lon,
                      ),
                  },
                ])
              }
            />
          ))}
      </Panel>
    </>
  );
}
export function Expenses({ owner }: { owner: string }) {
  const { trips } = useDiscovery();
  const [id, pick] = useState(trips[0]?.id);
  const trip = trips.find((t) => t.id === id);
  return (
    <>
      <Tabs
        items={trips.map((t, i) => String(i + 1) + ' · ' + t.title)}
        onChange={(s) => pick(trips[parseInt(s) - 1]?.id)}
        value={trips.findIndex((t) => t.id === id) + 1 + ' · ' + trip?.title}
      />
      <Ledger key={trip?.id ?? 'single'} trip={trip} owner={owner} />
    </>
  );
}
function Ledger({ trip, owner }: { trip?: Trip; owner: string }) {
  const { me } = useSocial();
  const group = trip?.shared;
  const [book, write, loaded] = useStored<{ people: string[]; rows: Row[] }>(
    'journey.ledger.' + owner + '.' + (trip?.id ?? 'one'),
    { people: ['Ben'], rows: [] },
  );
  const [remote, replace] = useState<Row[]>([]),
    [error, report] = useState(''),
    [busy, setBusy] = useState(false);
  const [payer, select] = useState('Ben'),
    [title, describe] = useState(''),
    [amount, price] = useState(''),
    [name, rename] = useState('');
  const path = '/v1/journey/expenses/' + group?.id;
  const rows = group ? remote : book.rows;
  const members = group ? [...new Set([...group.members.map((m) => m.id), ...rows.map((r) => r.payer)])] : book.people;
  const label = (who: string) => (group ? (group.members.find((m) => m.id === who)?.name ?? t('Eski üye')) : tx(who));
  const payments = settle(members, rows);
  const sync = useCallback(
    async (method: string, row?: Row) => {
      setBusy(true);
      try {
        const data = await api<{ rows: Row[] }>(path + (method === 'DELETE' ? '/' + row?.id : ''), {
          method,
          body: method === 'POST' ? { amount: row?.amount, title: row?.title } : undefined,
        });
        report('');
        replace(data.rows);
        if (method === 'POST') {
          price('');
          describe('');
        }
      } catch {
        report(t('Ortak defter güncellenemedi. Bağlantını kontrol et.'));
      } finally {
        setBusy(false);
      }
    },
    [path],
  );
  useEffect(() => {
    if (group) void sync('GET');
  }, [group?.id, sync]);
  function add() {
    const value = cents(amount);
    if (!value || !title.trim()) {
      report(t('Açıklama ve geçerli bir tutar gir.'));
      return;
    }
    const row = { payer: group ? (me?.id ?? '') : payer, amount: value, title: title.trim(), id: newId() };
    if (group) void sync('POST', row);
    else {
      write((v) => ({ ...v, rows: [row, ...v.rows] }));
      report('');
      price('');
      describe('');
    }
  }
  return (
    <>
      <Panel title={group ? t('Ortak defter') : t('Bu cihazdaki defter')}>
        <Copy>
          {group ? t('Herkes kendi ödemesini ekler.') : t('Kişi eklemek önceki masrafları da yeniden böler.')}{' '}
          {members.map(label).join(' · ')}
        </Copy>
        {group ? (
          <Button disabled={busy} title={t('Yenile')} icon="refresh-outline" light onPress={() => void sync('GET')} />
        ) : (
          <>
            <Field placeholder={t('Yeni katılımcı')} value={name} onChangeText={rename} maxLength={36} />
            <Button
              title={t('Kişi ekle')}
              light
              disabled={!loaded || !name.trim() || members.includes(name.trim())}
              onPress={() => {
                write((b) => ({ ...b, people: [...b.people, name.trim()] }));
                rename('');
              }}
            />
            <Copy>{t('Kim ödedi?')}</Copy>
            <Tabs value={payer} items={members} onChange={select} />
          </>
        )}
        {group?.role !== 'viewer' && (
          <>
            <Field placeholder={t('Harcama adı')} value={title} onChangeText={describe} />
            <Field placeholder={t('Tutar (₺)')} value={amount} keyboardType="decimal-pad" onChangeText={price} />
            <Button title={t('Masrafı ekle')} disabled={!loaded || busy} onPress={add} />
          </>
        )}
        {!!error && <Copy>{error}</Copy>}
      </Panel>
      <Panel title={t('Toplam') + ' · ' + localLira(rows.reduce((n, r) => n + r.amount, 0))}>
        {payments.length ? (
          payments.map((p, i) => (
            <Copy key={i}>
              {label(p.from)} → {label(p.to)} · {localLira(p.amount)}
            </Copy>
          ))
        ) : (
          <Copy>{t('Ödenecek borç yok.')}</Copy>
        )}
        {rows.map((r) => (
          <View key={r.id} style={{ gap: 4 }}>
            <Copy>
              {label(r.payer)} · {r.title} · {localLira(r.amount)}
            </Copy>
            {(!group || me?.id === r.payer) && (
              <Button
                light
                disabled={busy}
                title={t('Kaydı kaldır')}
                onPress={() =>
                  Alert.alert(t('Harcama silinsin mi?'), r.title, [
                    { text: t('Vazgeç') },
                    {
                      text: t('Sil'),
                      style: 'destructive',
                      onPress: () =>
                        group
                          ? void sync('DELETE', r)
                          : write((v) => ({ ...v, rows: v.rows.filter((k) => k.id !== r.id) })),
                    },
                  ])
                }
              />
            )}
          </View>
        ))}
      </Panel>
    </>
  );
}
