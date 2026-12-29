import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Alert } from '../services/appAlert';
import { useSocial } from '../context/SocialContext';
import { newId, useStored } from '../features/storage';
import { t } from '../i18n';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { LegalSheet } from './LegalSheet';
import { Pressable } from './Pressable';
import { TravelButton, travel } from './TravelUI';

/*
 * YAPAY ZEKÂ İZNİ (App Store 5.1.2(i), 27 Aralık 2026): ilk sorudan önce neyin kime gittiği söylenir ve açık onay alınır.
 * Onay cihazda durur; Ayarlar › Verilerim ve gizlilik'ten geri alınır. Onay yokken plan, güzergâh ve konaklama
 * hesapları yine çalışır, yalnız yazılı yanıt istenmez.
 */
export const useAiPermission = () => useStored('ai.consent', false);

/** `ask` onay varsa hemen, yoksa kartın yanıtını bekleyip döner. Kart, çağıranın sohbetinde çizilir. */
export function useAiConsent() {
  const [allowed, setAllowed] = useAiPermission();
  const latest = useRef(allowed);
  latest.current = allowed;
  const [decide, setDecide] = useState<(ok: boolean) => void>();
  const ask = useCallback((signal: AbortSignal) => latest.current ? Promise.resolve(true) : new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      signal.removeEventListener('abort', cancel);
      setDecide(undefined);
      if (ok) setAllowed(true);
      resolve(ok);
    };
    const cancel = () => finish(false);
    signal.addEventListener('abort', cancel);
    setDecide(() => finish);
  }), [setAllowed]);
  return { ask, card: decide ? <AiConsentCard onAnswer={decide} /> : null };
}

const facts: { icon: IconName; text: string }[] = [
  { icon: 'send-outline', text: 'Yazdığın soru, sohbetin son mesajları ve sorduğun yerin bilgisi Orvian sunucusundan yapay zekâ sağlayıcımız Cloudflare’e gönderilir.' },
  { icon: 'mic-outline', text: 'Sesli sorarsan kaydın yalnız yazıya çevrilmek için gönderilir ve saklanmaz.' },
  { icon: 'lock-closed-outline', text: 'Adın, e-postan ve bulunduğun konum gönderilmez; soruların saklanmaz.' },
  { icon: 'alert-circle-outline', text: 'Yanıtlar hatalı olabilir. Saat, ücret ve yol durumunu resmî kaynaktan doğrula.' },
];

function AiConsentCard({ onAnswer }: { onAnswer: (ok: boolean) => void }) {
  const [legal, setLegal] = useState(false);
  return <View style={styles.card} accessibilityLiveRegion="polite">
    <Text accessibilityRole="header" style={styles.title}>{t('Yapay zekâ yanıtlasın mı?')}</Text>
    {facts.map((fact) => <View key={fact.icon} style={styles.fact}>
      <Ionicons name={fact.icon} size={18} color={travel.pine} style={styles.factIcon} />
      <Text style={styles.text}>{t(fact.text)}</Text>
    </View>)}
    <TravelButton title={t('Kabul et ve sor')} onPress={() => { haptics.success(); onAnswer(true); }} style={styles.accept} />
    <View style={styles.links}>
      <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); onAnswer(false); }} style={styles.link}>
        <Text style={styles.linkText}>{t('Şimdi değil')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => setLegal(true)} style={styles.link}>
        <Text style={styles.linkText}>{t('Gizlilik Politikası')}</Text>
      </Pressable>
    </View>
    <LegalSheet kind={legal ? 'privacy' : null} onClose={() => setLegal(false)} />
  </View>;
}

/** "Yanıtı bildir": yanlış ya da uygunsuz yanıt. Soru ve yanıt yalnız kullanıcı bildirirse incelemeye gider. */
export function AnswerReport({ question, answer }: { question: string; answer: string }) {
  const { report } = useSocial();
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const send = (reason: string) => {
    setState('busy');
    report('ai:' + newId(), reason, 'S: ' + question + '\nY: ' + answer).then(() => { haptics.success(); setState('sent'); })
      .catch(() => { setState('idle'); Alert.alert(t('Bildirilemedi'), t('İnternet bağlantını kontrol edip tekrar dene.')); });
  };
  const open = () => Alert.alert(t('Yanıtta sorun ne?'), t('Soru ve yanıt incelenmek üzere Orvian ekibine gönderilir.'), [
    { text: t('Vazgeç'), style: 'cancel' },
    { text: t('Yanlış bilgi'), onPress: () => send('Yanlış bilgi') },
    { text: t('Uygunsuz içerik'), style: 'destructive', onPress: () => send('Uygunsuz içerik') },
  ]);
  return <Pressable accessibilityRole="button" disabled={state !== 'idle'} onPress={open} hitSlop={8} style={styles.report}>
    <Ionicons name={state === 'sent' ? 'checkmark' : 'flag-outline'} size={14} color={travel.muted} />
    <Text style={styles.reportText}>{t(state === 'sent' ? 'Bildirildi, inceleyeceğiz' : 'Yanıtı bildir')}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 11, borderRadius: 23, borderCurve: 'continuous', borderWidth: 1, borderColor: '#D9C9EE', backgroundColor: '#FFFFFF' },
  title: { color: travel.ink, fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  fact: { flexDirection: 'row', gap: 10 },
  factIcon: { marginTop: 1 },
  text: { flex: 1, color: travel.muted, fontSize: 14, lineHeight: 20 },
  accept: { marginTop: 3 },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  link: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  linkText: { color: travel.pine, fontSize: 14, fontWeight: '700' },
  report: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', minHeight: 28 },
  reportText: { color: travel.muted, fontSize: 12, fontWeight: '600' },
});
