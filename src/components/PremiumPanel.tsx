import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import type { PurchasesPackage } from 'react-native-purchases';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePremium } from '../context/PremiumContext';
import { brand, colors, radius, spacing, type } from '../theme';
import { AnimatedIcon } from './AnimatedIcon';
import { ActionButton, ui } from './ScreenKit';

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
      if (active === true) setFeedback('Veyora Plus etkin.');
      else if (active === false) setFeedback('Mağaza erişimi henüz doğrulamadı. Satın alımları geri yükleyebilirsin.');
    } catch {
      setFeedback('Satın alma tamamlanamadı. Mağaza bağlantını kontrol edip yeniden dene.');
    }
  }

  async function restore() {
    setFeedback('');
    try {
      const active = await store.restore();
      setFeedback(active ? 'Veyora Plus geri yüklendi.' : 'Bu mağaza hesabında etkin Veyora Plus aboneliği bulunamadı.');
    } catch {
      setFeedback('Satın alımlar geri yüklenemedi. Biraz sonra tekrar dene.');
    }
  }

  return <View style={styles.body}>
    <LinearGradient colors={[brand.navy, brand.navyLight]} style={styles.cover}>
      <View style={styles.icon}><AnimatedIcon name="trophy" size={52} fallbackColor={brand.navy} /></View>
      <Text accessibilityRole="header" style={styles.title}>Veyora Plus</Text>
      <Text style={styles.subtitle}>{store.active ? 'Üyeliğin etkin.' : 'Gezi planlarını ve duraklarını yanında taşı.'}</Text>
    </LinearGradient>
    <View style={styles.benefits}>
      {benefits.map((item) => <View key={item.title} style={styles.benefit}>
        <Ionicons name={item.icon} size={23} color={brand.goldInk} />
        <View style={ui.flex}><Text style={styles.label}>{item.title}</Text><Text style={ui.muted}>{item.detail}</Text></View>
      </View>)}
    </View>

    {store.active ? <ActionButton secondary icon="settings-outline" title="Üyeliği yönet"
      onPress={() => { void store.manage().catch(() => setFeedback('Üyelik ayarları açılamadı. Mağaza hesabını kontrol et.')); }} />
    : status === 'preview' ? <Text style={styles.status}>Abonelik önizlemesi. Satın alma, mağazaya bağlı uygulama sürümünde açılır.</Text>
    : status === 'error' ? <ActionButton secondary title="Mağazaya yeniden bağlan" icon="refresh" onPress={store.reconnect} />
    : plansError ? <ActionButton secondary title="Planları yeniden yükle" icon="refresh" onPress={() => setRetry((value) => value + 1)} />
    : !plans ? <Text accessibilityLiveRegion="polite" style={styles.status}>Mağaza planları yükleniyor…</Text>
    : plans.length === 0 ? <Text style={styles.status}>Mağazada şu anda bir abonelik planı bulunamadı.</Text>
    : <>
      <View style={styles.plans}>
        {plans.map((plan) => {
          const checked = selectedId === plan.identifier;
          return <Pressable key={plan.identifier} accessibilityRole="radio" accessibilityState={{ checked, disabled: store.busy }}
            disabled={store.busy} style={[styles.plan, checked && styles.planSelected]} onPress={() => setSelectedId(plan.identifier)}>
            <Ionicons name={checked ? 'radio-button-on' : 'radio-button-off'} size={21} color={brand.navy} />
            <View style={ui.flex}>
              <Text style={styles.label}>{plan.product.title}</Text>
              <Text style={ui.muted}>{periodLabel(plan.product.subscriptionPeriod) ?? 'Abonelik'}</Text>
            </View>
            <Text style={styles.price}>{plan.product.priceString}</Text>
          </Pressable>;
        })}
      </View>
      <ActionButton title="Abone ol" icon="arrow-forward" busy={store.busy} disabled={!selected} onPress={() => { void buy(); }} />
      {selected ? <Text style={styles.status}>{period ? selected.product.priceString + ' / ' + period + '. ' : ''}{selected.product.defaultOption?.isPrepaid ? 'Ön ödemeli plan otomatik yenilenmez.' : 'Abonelik iptal edilene kadar yenilenir.'} Üyeliğini mağaza hesabından yönetebilirsin.</Text> : null}
    </>}
    {status === 'ready' ? <ActionButton secondary title="Satın alımları geri yükle" icon="refresh" disabled={store.busy} onPress={() => { void restore(); }} /> : null}
    {feedback ? <Text accessibilityLiveRegion="polite" style={styles.status}>{feedback}</Text> : null}
    {termsUrl || privacyUrl ? <View style={styles.links}>
      {termsUrl ? <PolicyLink label="Kullanım koşulları" url={termsUrl} /> : null}
      {privacyUrl ? <PolicyLink label="Gizlilik" url={privacyUrl} /> : null}
    </View> : null}
  </View>;
}

function PolicyLink({ label, url }: { label: string; url: string }) {
  return <Pressable accessibilityRole="link" hitSlop={8} onPress={() => { void Linking.openURL(url).catch(() => undefined); }}>
    <Text style={styles.link}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  body: { gap: spacing.md, paddingBottom: spacing.md },
  cover: { borderRadius: radius.xl, padding: spacing.lg, gap: spacing.xs },
  icon: { alignItems: 'center', justifyContent: 'center', width: 62, height: 62, borderRadius: radius.lg, backgroundColor: brand.goldWash, marginBottom: spacing.xs },
  title: { ...type.display, color: brand.cream },
  subtitle: { ...type.body, color: brand.mutedOnNavy },
  benefits: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.md },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  label: { ...type.headline, color: colors.ink },
  status: { ...type.caption, color: colors.muted },
  plans: { gap: spacing.xs },
  plan: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md },
  planSelected: { backgroundColor: brand.goldWash, borderColor: '#CEAA6F' },
  price: { ...type.headline, color: brand.navy, maxWidth: '38%', textAlign: 'right' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingVertical: spacing.xs },
  link: { ...type.caption, color: brand.navy, textDecorationLine: 'underline' },
});
