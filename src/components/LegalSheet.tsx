import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import { Sheet } from './Sheet';
import { legalContact, legalDocuments, legalUpdated } from '../data/legal';
import type { LegalKind } from '../data/legal';
import { colors, displayFont, radius, spacing } from '../theme';

import { t, tx } from '../i18n';
/*
 * Kullanım Koşulları / Gizlilik Politikası / KVKK Aydınlatma Metni tam metni. Her yerden `openLegal('terms' | 'privacy' | 'kvkk')` ile açılır;
 * `LegalHost` App.tsx'te bir kez kurulur (giriş ekranında da çalışır).
 */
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
  const document = legalDocuments[shown];
  const others = (['terms', 'privacy', 'kvkk'] as const).filter((item) => item !== shown);
  return <Sheet title={document.title} visible={kind !== null} onClose={onClose} swipeToClose>
    <View style={styles.body}>
      <Text style={styles.updated}>Yürürlük tarihi: {legalUpdated}</Text>
      <View style={styles.summary}>
        <Text style={styles.summaryTitle}>{t('Kısaca')}</Text>
        <Text style={styles.summaryText}>{tx(document.summary)}</Text>
      </View>
      {document.sections.map((section) => <View key={section.title} style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>{tx(section.title)}</Text>
        {section.paragraphs.map((paragraph, index) => <Text key={index} style={styles.paragraph}>{tx(paragraph)}</Text>)}
      </View>)}
      <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL('mailto:' + legalContact).catch(() => undefined); }} style={styles.contact}>
        <Text style={styles.contactText}>Soruların için: {legalContact}</Text>
      </Pressable>
      {others.map((other, index) => <Pressable key={other} accessibilityRole="button" onPress={() => setShown(other)}
        style={[styles.switch, index < others.length - 1 && styles.switchTight]}>
        <Text style={styles.switchText}>{legalDocuments[other].title} →</Text>
      </Pressable>)}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
  updated: { color: colors.muted, fontSize: 13 },
  summary: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, gap: 6,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  summaryTitle: { fontFamily: displayFont, fontSize: 18, color: colors.ink },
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
