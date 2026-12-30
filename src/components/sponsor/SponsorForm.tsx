import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import type { IconName } from '../../icons';
import { t, tx } from '../../i18n';
import { legalContact } from '../../data/legal';
import { Alert } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import { api, ApiError, apiEnabled } from '../../services/social/api';
import { Pressable } from '../Pressable';
import { TravelButton, travel } from '../TravelUI';
import { JellyGlyph } from '../JellyIcon';

const packages: ReadonlyArray<{ tier: 1 | 2 | 3; icon: IconName; title: string; detail: string }> = [
  { tier: 1, icon: 'location-outline', title: 'Standart', detail: 'Haritada adınla kendi işaretin, yol tarifi, telefon ve web sitesi.' },
  { tier: 2, icon: 'star-outline', title: 'Öne çıkan', detail: 'Standart + Keşfet’te yakındaki gezginlere kart, kampanya ve kupon kodu.' },
  { tier: 3, icon: 'diamond-outline', title: 'Vitrin', detail: 'Öne çıkan + yolu senin yakınından geçenlere rota üstünde görünme.' },
];

/**
 * iPhone'da paket seçtirilmez: Apple, uygulamanın içinde gösterilecek reklamın uygulamada satılmasını kendi ödeme sistemine bağlıyor (3.1.3(g)).
 * Orada form yalnız iletişim başvurusudur; paket görüşmede belirlenir ve konsoldan girilir.
 */
const offersPackages = Platform.OS !== 'ios';

/** İşletme başvurusu (30 Aralık 2026): yönetim konsoluna düşer. Uygulamada ödeme alınmaz; fiyat ve tarih görüşmede belirlenir. */
export function SponsorForm({ onSent, initial }: { onSent?: () => void; /** İşletme hesabından açılınca bilinenler dolu gelir. */ initial?: { name: string; contact: string; city: string } }) {
  const [tier, setTier] = useState<1 | 2 | 3>(offersPackages ? 2 : 1);
  const [name, setName] = useState(initial?.name ?? '');
  const [contact, setContact] = useState(initial?.contact ?? '');
  const [city, setCity] = useState(initial?.city.slice(0, 60) ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const ready = Boolean(name.trim() && contact.trim());

  function mail() {
    const chosen = packages.find((item) => item.tier === tier)!;
    const body = [t('İşletme') + ' · ' + name.trim(), ...(offersPackages ? [t('Paket') + ' · ' + t(chosen.title)] : []), t('Bölge') + ' · ' + city.trim(), contact.trim(), '', note.trim()].join('\n');
    void Linking.openURL('mailto:' + legalContact + '?subject=' + encodeURIComponent('Orvian · ' + t('İşletmeni öne çıkar')) + '&body=' + encodeURIComponent(body))
      .catch(() => Alert.alert(t('E-posta açılamadı'), legalContact));
  }
  async function send() {
    if (busy || !ready) return;
    if (!apiEnabled) { mail(); return; }
    setBusy(true);
    try {
      await api('/v1/sponsor-leads', { method: 'POST', auth: false, body: { name: name.trim(), contact: contact.trim(), city: city.trim(), note: note.trim(), tier } });
      haptics.success();
      setSent(true);
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 404) mail();
      else Alert.alert(t('Başvuru gönderilemedi'), problem instanceof ApiError && problem.status ? tx(problem.message) : t('İnternet bağlantını kontrol edip yeniden dene.'));
    } finally { setBusy(false); }
  }

  if (sent) return <View style={styles.done} accessibilityLiveRegion="polite">
    <Ionicons name="checkmark-circle" size={54} color={travel.pine} />
    <Text accessibilityRole="header" style={styles.title}>{t('Başvurun bize ulaştı')}</Text>
    <Text style={[styles.detail, styles.center]}>{t('Paket, fiyat ve yayın tarihi için yazdığın iletişim bilgisinden sana döneceğiz.')}</Text>
    {onSent ? <TravelButton title={t('Tamam')} onPress={onSent} /> : null}
  </View>;

  const fields = [
    { label: 'İşletme adı', value: name, change: setName, max: 80 }, { label: 'Telefon ya da e-posta', value: contact, change: setContact, max: 120 },
    { label: 'İl ve ilçe', value: city, change: setCity, max: 60 }, { label: 'Eklemek istediklerin (isteğe bağlı)', value: note, change: setNote, max: 500 },
  ];
  return <View style={styles.form}>
    <Text style={styles.detail}>{t('İşletmen, yakınından geçen gezginlere “Sponsorlu” etiketiyle gösterilir. Kaç kişinin gördüğünü ve yol tarifi aldığını raporlarız.')}</Text>
    {offersPackages ? <View accessibilityRole="radiogroup" style={styles.packages}>
      {packages.map((item) => <Pressable key={item.tier} accessibilityRole="radio" accessibilityState={{ checked: tier === item.tier }}
        onPress={() => { haptics.selection(); setTier(item.tier); }} style={[styles.package, tier === item.tier && styles.chosen]}>
        <JellyGlyph name={item.icon} size={22} color={travel.pine} />
        <View style={styles.copy}><Text style={styles.name}>{t(item.title)}</Text><Text style={styles.detail}>{t(item.detail)}</Text></View>
        <Ionicons name={tier === item.tier ? 'radio-button-on' : 'radio-button-off'} size={21} color={travel.pine} />
      </Pressable>)}
    </View> : null}
    {fields.map((field) => <TextInput key={field.label} value={field.value} onChangeText={field.change} maxLength={field.max} multiline={field.max === 500}
      placeholder={t(field.label)} accessibilityLabel={t(field.label)} placeholderTextColor="#6F6886" autoCapitalize={field.change === setContact ? 'none' : 'sentences'}
      style={[styles.input, field.max === 500 && styles.long]} />)}
    <TravelButton title={t(busy ? 'Gönderiliyor…' : 'Teklif iste')} icon="paper-plane-outline" disabled={!ready} busy={busy} onPress={() => { void send(); }} />
    <Text style={styles.note}>{t('Bilgilerini yalnız bu başvuru için sana dönmekte kullanırız. İşlem bitince, en geç 180 gün sonra silinir.')}</Text>
  </View>;
}

const styles = StyleSheet.create({
  form: { gap: 13 },
  packages: { gap: 9 },
  package: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 19, borderCurve: 'continuous', borderWidth: 1.5, borderColor: '#E9E4F1', backgroundColor: '#FFFFFF' },
  chosen: { borderColor: travel.pine, backgroundColor: '#F5F1FF' },
  copy: { flex: 1, gap: 2 },
  name: { color: '#15142B', fontSize: 16, lineHeight: 21, fontWeight: '800' },
  title: { color: '#15142B', fontSize: 22, lineHeight: 28, fontWeight: '800', textAlign: 'center' },
  detail: { color: '#5E5578', fontSize: 14, lineHeight: 20 },
  center: { textAlign: 'center' },
  input: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 17, borderCurve: 'continuous', borderWidth: 1, borderColor: '#E9E4F1', backgroundColor: '#FFFFFF', color: '#15142B', fontSize: 16 },
  long: { minHeight: 92, textAlignVertical: 'top' },
  note: { color: '#6B6480', fontSize: 12, lineHeight: 17 },
  done: { alignItems: 'center', gap: 13, paddingVertical: 30, paddingHorizontal: 12 },
});
