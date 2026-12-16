import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { PurchasesPackage } from 'react-native-purchases';
import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import { usePremium } from '../context/PremiumContext';
import { spacing } from '../theme';
import { TravelButton, TravelPanel, travel } from './TravelUI';
import { LegalSheet } from './LegalSheet';
import type { LegalKind } from '../data/legal';

import { t, tx } from '../i18n';
const benefits = [
  { icon: 'document-text-outline', title: 'Gezi planı dosyası', detail: 'Günleri, durakları ve notları tek bir dosyaya aktar.' },
  { icon: 'location-outline', title: 'GPX durakları', detail: 'Kaydettiğin noktaları GPX destekleyen harita uygulamalarına taşı.' },
] as const;
const privacyUrl = process.env.EXPO_PUBLIC_VEYORA_PRIVACY_URL;
const termsUrl = process.env.EXPO_PUBLIC_VEYORA_TERMS_URL
  || (Platform.OS === 'ios' ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/' : undefined);

function periodLabel(period?: string | null) {
  const interval = /^P(\d+)([DWMY])$/.exec(period ?? '');
  if (!interval) return undefined;
  const [, amount, unit] = interval;
  const labels: Record<string, string> = { D: 'gün', W: 'hafta', M: 'ay', Y: 'yıl' };
  return amount + ' ' + labels[unit];
}

export function PremiumPanel() {
  const store = usePremium();
  const { loadPlans, status } = store;
  const [plans, setPlans] = useState<PurchasesPackage[]>();
  const [selectedId, setSelectedId] = useState<string>();
  const [plansError, setPlansError] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [retry, setRetry] = useState(0);
  const [legal, setLegal] = useState<LegalKind | null>(null);

  useEffect(() => {
    if (status !== 'ready') return;
    let current = true;
    setPlans(undefined);
    setPlansError(false);
    void loadPlans().then((items) => {
      if (!current) return;
      setPlans(items);
      setSelectedId(items.find((plan) => plan.product.subscriptionPeriod === 'P1M')?.identifier ?? items[0]?.identifier);
    }).catch(() => { if (current) setPlansError(true); });
    return () => { current = false; };
  }, [status, loadPlans, retry]);

  const selected = plans?.find((plan) => plan.identifier === selectedId);
  const period = periodLabel(selected?.product.subscriptionPeriod);

  async function buy() {
    if (!selected) return;
    setFeedback('');
    try {
      const active = await store.buy(selected);
      if (active === true) setFeedback('Orvian Plus etkin.');
      else if (active === false) setFeedback('Mağaza erişimi henüz doğrulamadı. Satın alımları geri yükleyebilirsin.');
    } catch {
      setFeedback('Satın alma tamamlanamadı. Mağaza bağlantını kontrol edip yeniden dene.');
    }
  }

  async function restore() {
    setFeedback('');
    try {
      const active = await store.restore();
      setFeedback(active ? 'Orvian Plus geri yüklendi.' : 'Bu mağaza hesabında etkin Orvian Plus aboneliği bulunamadı.');
    } catch {
      setFeedback('Satın alımlar geri yüklenemedi. Biraz sonra tekrar dene.');
    }
  }

  return <View style={styles.body}>
    <TravelPanel style={styles.cover}>
      <Text accessibilityRole="header" style={styles.title}>{t('Orvian Plus')}</Text>
      <Text style={styles.subtitle}>{store.active ? 'Üyeliğin etkin.' : 'Gezi planlarını ve duraklarını yanında taşı.'}</Text>
    </TravelPanel>
    <TravelPanel style={styles.benefits}>
      {benefits.map((item) => <View key={item.title} style={styles.benefit}>
        <Ionicons name={item.icon} size={23} color={travel.ink} />
        <View style={styles.copy}><Text style={styles.label}>{tx(item.title)}</Text><Text style={styles.status}>{tx(item.detail)}</Text></View>
      </View>)}
    </TravelPanel>

    {store.active ? <TravelButton secondary icon="settings-outline" title={t('Üyeliği yönet')}
      onPress={() => { void store.manage().catch(() => setFeedback('Üyelik ayarları açılamadı. Mağaza hesabını kontrol et.')); }} />
    : status === 'preview' ? <Text style={styles.status}>{t('Abonelik önizlemesi. Satın alma, mağazaya bağlı uygulama sürümünde açılır.')}</Text>
    : status === 'error' ? <TravelButton secondary title={t('Mağazaya yeniden bağlan')} icon="refresh" onPress={store.reconnect} />
    : plansError ? <TravelButton secondary title={t('Planları yeniden yükle')} icon="refresh" onPress={() => setRetry((value) => value + 1)} />
    : !plans ? <Text accessibilityLiveRegion="polite" style={styles.status}>{t('Mağaza planları yükleniyor…')}</Text>
    : plans.length === 0 ? <Text style={styles.status}>{t('Mağazada şu anda bir abonelik planı bulunamadı.')}</Text>
    : <>
      <View style={styles.plans}>
        {plans.map((plan) => {
          const checked = selectedId === plan.identifier;
          return <Pressable key={plan.identifier} accessibilityRole="radio" accessibilityState={{ checked, disabled: store.busy }}
            disabled={store.busy} style={[styles.plan, checked && styles.planSelected]} onPress={() => setSelectedId(plan.identifier)}>
            <Ionicons name={checked ? 'radio-button-on' : 'radio-button-off'} size={21} color={travel.ink} />
            <View style={styles.copy}>
              <Text style={styles.label}>{tx(plan.product.title)}</Text>
              <Text style={styles.status}>{periodLabel(plan.product.subscriptionPeriod) ?? 'Abonelik'}</Text>
            </View>
            <Text style={styles.price}>{tx(plan.product.priceString)}</Text>
          </Pressable>;
        })}
      </View>
      <TravelButton title={t('Abone ol')} icon="arrow-forward" busy={store.busy} disabled={!selected} onPress={() => { void buy(); }} />
      {selected ? <Text style={styles.status}>{period ? selected.product.priceString + ' / ' + period + '. ' : ''}{selected.product.defaultOption?.isPrepaid ? 'Ön ödemeli plan otomatik yenilenmez.' : 'Abonelik iptal edilene kadar yenilenir.'} Üyeliğini mağaza hesabından yönetebilirsin.</Text> : null}
    </>}
    {status === 'ready' ? <TravelButton secondary title={t('Satın alımları geri yükle')} icon="refresh" disabled={store.busy} onPress={() => { void restore(); }} /> : null}
    {feedback ? <Text accessibilityLiveRegion="polite" style={styles.status}>{tx(feedback)}</Text> : null}
    <View style={styles.links}>
      <PolicyLink label={t('Kullanım koşulları')} url={termsUrl} onPress={() => setLegal('terms')} />
      <PolicyLink label={t('Gizlilik')} url={privacyUrl} onPress={() => setLegal('privacy')} />
    </View>
    <LegalSheet kind={legal} onClose={() => setLegal(null)} />
  </View>;
}

/** Dış adres tanımlıysa onu, değilse uygulama içindeki tam metni açar. */
function PolicyLink({ label, url, onPress }: { label: string; url?: string; onPress: () => void }) {
  return <Pressable accessibilityRole="link" hitSlop={8} onPress={() => { if (url) void Linking.openURL(url).catch(() => undefined); else onPress(); }}>
    <Text style={styles.link}>{tx(label)}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  body: { gap: spacing.md, paddingBottom: spacing.md },
  cover: { gap: 5, padding: 18, borderRadius: 28 },
  title: { color: travel.ink, fontSize: 29, lineHeight: 35, fontWeight: '800', letterSpacing: -0.7 },
  subtitle: { color: travel.muted, fontSize: 15, lineHeight: 21 },
  benefits: { paddingHorizontal: 15, paddingVertical: 3, borderRadius: 25 },
  benefit: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingVertical: 10 },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  label: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  status: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  plans: { gap: spacing.xs },
  plan: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: travel.line,
    backgroundColor: '#FFFFFFBB', borderRadius: 23, borderCurve: 'continuous', padding: spacing.md },
  planSelected: { backgroundColor: travel.mint, borderColor: travel.accent },
  price: { color: travel.ink, fontSize: 15, fontWeight: '700', maxWidth: '38%', textAlign: 'right' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingVertical: spacing.xs },
  link: { color: travel.ink, fontSize: 13, textDecorationLine: 'underline' },
});
