import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import { Sheet } from './Sheet';
import { accountMinAge, legalAddress, legalContact, legalDocuments, legalEntity, legalUpdated } from '../data/legal';
import type { LegalKind } from '../data/legal';
import { englishLegal } from '../data/legalEn';
import { colors, radius, spacing } from '../theme';

import { currentLanguage, t } from '../i18n';
import { writtenDate } from '../i18n/dates';
/*
 * Kullanım Koşulları / Gizlilik Politikası / KVKK Aydınlatma Metni tam metni. Her yerden `openLegal('terms' | 'privacy' | 'kvkk')` ile açılır;
 * `LegalHost` App.tsx'te bir kez kurulur (giriş ekranında da çalışır).
 * Türkçede asıl metin, diğer bütün dillerde İngilizcesi görünür; başlık ve özet yine seçili dildedir.
 */
const english = englishLegal({ contact: legalContact, entity: legalEntity, address: legalAddress, minAge: accountMinAge });
function legalText(kind: LegalKind) {
  const original = legalDocuments[kind];
  if (currentLanguage() === 'tr') return original;
  const summary = t(original.summary);
  return { ...english[kind], title: t(original.title), summary: summary === original.summary ? english[kind].summary : summary };
}

const listeners = new Set<(kind: LegalKind) => void>();
export function openLegal(kind: LegalKind) {
  listeners.forEach((listener) => listener(kind));
}

/** Uygulama kökünde (giriş ekranı için). Başka bir sayfanın (modal) içinden açarken `LegalSheet`'i orada kur. */
export function LegalHost() {
  const [kind, setKind] = useState<LegalKind | null>(null);
  useEffect(() => {
    const listener = (next: LegalKind) => setKind(next);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  return <LegalSheet kind={kind} onClose={() => setKind(null)} />;
}

export function LegalSheet({ kind, onClose }: { kind: LegalKind | null; onClose: () => void }) {
  const [shown, setShown] = useState<LegalKind>(kind ?? 'terms');
  useEffect(() => { if (kind) setShown(kind); }, [kind]);
  const document = legalText(shown);
  const language = currentLanguage();
  const others = (['terms', 'privacy', 'kvkk'] as const).filter((item) => item !== shown);
  return <Sheet title={document.title} visible={kind !== null} onClose={onClose} appearance="minimal" swipeToClose>
    <View style={styles.body}>
      <Text style={styles.updated}>{t('Yürürlük tarihi: {date}', { date: writtenDate(legalUpdated) })}</Text>
      <View style={styles.summary}>
        <Text style={styles.summaryTitle}>{t('Kısaca')}</Text>
        <Text style={styles.summaryText}>{document.summary}</Text>
      </View>
      {language !== 'tr' && language !== 'en' ? <Text style={styles.updated}>{t('Metnin tamamı şimdilik Türkçe ve İngilizce yayınlanıyor.')}</Text> : null}
      {document.sections.map((section) => <View key={section.title} style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>{section.title}</Text>
        {section.paragraphs.map((paragraph, index) => <Text key={index} style={styles.paragraph}>{paragraph}</Text>)}
      </View>)}
      <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL('mailto:' + legalContact).catch(() => undefined); }} style={styles.contact}>
        <Text style={styles.contactText}>{t('Soruların için: {email}', { email: legalContact })}</Text>
      </Pressable>
      {others.map((other, index) => <Pressable key={other} accessibilityRole="button" onPress={() => setShown(other)}
        style={[styles.switch, index < others.length - 1 && styles.switchTight]}>
        <Text style={styles.switchText}>{t(legalDocuments[other].title)} →</Text>
      </Pressable>)}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
  updated: { color: colors.muted, fontSize: 13 },
  summary: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, gap: 6,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  summaryTitle: { fontWeight: '800', fontSize: 17, letterSpacing: -0.3, color: colors.ink },
  summaryText: { fontSize: 15, lineHeight: 22, color: colors.ink },
  section: { gap: 6 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.ink, marginTop: spacing.xs },
  paragraph: { fontSize: 15, lineHeight: 22, color: colors.muted },
  contact: { paddingVertical: spacing.xs },
  contactText: { color: colors.green, fontSize: 15, fontWeight: '600' },
  switch: { alignSelf: 'flex-start', paddingVertical: spacing.xs, marginBottom: spacing.lg },
  switchTight: { marginBottom: 0 },
  switchText: { color: colors.green, fontSize: 15, fontWeight: '600' },
});
