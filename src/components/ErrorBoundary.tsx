import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Component } from 'react';
import type { ComponentType, ErrorInfo, ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import { colors, radius, spacing, type } from '../theme';
import { liquid } from './liquid';

import { t } from '../i18n';
type State = { error: Error | null; attempt: number };

/** Bir ekranda beklenmeyen hata olursa uygulamanın tamamı kapanmaz; ekran kendini yeniden kurabilir. */
export class ErrorBoundary extends Component<{ name: string; children: ReactNode }, State> {
  state: State = { error: null, attempt: 0 };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (__DEV__) console.warn('[Orvian] ' + this.props.name + ' ekranında hata:', error.message, info.componentStack);
  }

  render() {
    if (!this.state.error) return <View key={this.state.attempt} style={styles.fill}>{this.props.children}</View>;
    return <View style={[styles.fill, styles.center]}>
      <View style={styles.icon}><Ionicons name="refresh" size={26} color={colors.green} /></View>
      <Text style={styles.title}>{t('Bir şeyler ters gitti')}</Text>
      <Text style={styles.body}>{t('{name} ekranı beklenmedik bir hatayla karşılaştı. Verilerin güvende; ekranı yeniden yükleyebilirsin.', { name: t(this.props.name) })}</Text>
      <Pressable accessibilityRole="button" onPress={() => this.setState((state) => ({ error: null, attempt: state.attempt + 1 }))} style={styles.button}>
        <Text style={styles.buttonText}>{t('Yeniden yükle')}</Text>
      </Pressable>
    </View>;
  }
}

export function withErrorBoundary<P extends object>(Screen: ComponentType<P>, name: string) {
  return function Guarded(props: P) {
    return <ErrorBoundary name={name}><Screen {...props} /></ErrorBoundary>;
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm, backgroundColor: colors.background },
  icon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mint },
  title: { ...type.title, color: colors.ink },
  body: { ...type.body, color: colors.muted, textAlign: 'center', maxWidth: 320 },
  button: { marginTop: spacing.sm, minHeight: 48, paddingHorizontal: spacing.lg, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', ...liquid.primary },
  buttonText: { color: colors.onDark, fontSize: 16, fontWeight: '700' },
});
