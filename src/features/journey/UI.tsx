import { t, tx } from '../../i18n';
import { useState } from 'react';
import { provinces } from '../../data/provinces';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, Text, TextInput, View, StyleSheet, FlatList } from 'react-native';
import { Ionicons } from '@react-native-vector-icons/ionicons';
export const styles = StyleSheet.create({
  panel: {
    backgroundColor: '#FFFFFFF2',
    borderRadius: 24,
    borderColor: '#E8E4F4',
    borderWidth: 1,
    gap: 12,
    padding: 16,
  },
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.55, color: '#211738' },
  text: { color: '#615870', fontSize: 15, lineHeight: 21 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  button: {
    minHeight: 46,
    borderRadius: 17,
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    borderRadius: 16,
    backgroundColor: '#F7F5FC',
    borderWidth: 1,
    borderColor: '#E4DFF0',
    minHeight: 48,
    paddingHorizontal: 14,
    color: '#23183D',
    fontSize: 16,
  },
});
export function Panel({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.panel}>
      {title && <Text style={styles.title}>{title}</Text>}
      {children}
    </View>
  );
}
export function Copy({ children }: { children: ReactNode }) {
  return <Text style={styles.text}>{children}</Text>;
}
export function Button({
  title,
  onPress,
  icon,
  light,
  disabled,
}: {
  title: string;
  onPress: () => void;
  icon?: ComponentProps<typeof Ionicons>['name'];
  light?: boolean;
  disabled?: boolean;
}) {
  const color = light ? '#513198' : 'white';
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { opacity: disabled ? 0.55 : pressed ? 0.8 : 1, backgroundColor: light ? '#EEE9FB' : '#5533A7' },
      ]}
    >
      {icon && <Ionicons name={icon} size={19} color={color} />}
      <Text style={{ flexShrink: 1, fontSize: 15, fontWeight: '700', color }}>{title}</Text>
    </Pressable>
  );
}
export function Field(props: ComponentProps<typeof TextInput>) {
  return (
    <TextInput
      accessibilityLabel={props.placeholder}
      placeholderTextColor="#726686"
      maxLength={100}
      style={styles.input}
      {...props}
    />
  );
}
export function Tabs({
  items,
  value,
  onChange,
}: {
  items: readonly string[];
  value: string;
  onChange: (name: string) => void;
}) {
  return (
    <FlatList
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={4}
      contentContainerStyle={{ gap: 6 }}
      data={items}
      keyExtractor={(s, i) => s + i}
      extraData={value}
      renderItem={({ item }) => <Button title={tx(item)} onPress={() => onChange(item)} light={item !== value} />}
    />
  );
}

export function CityPicker({ city, onChange }: { city: string; onChange: (city: string) => void }) {
  const [q, set] = useState('');
  const names = provinces
    .map((p) => p.name)
    .filter((n) => n.toLocaleLowerCase('tr').includes(q.trim().toLocaleLowerCase('tr')));
  return (
    <View style={{ gap: 9 }}>
      <Field placeholder={city ? t('Şehir ara') + ' · ' + city : t('Şehir ara')} value={q} onChangeText={set} clearButtonMode="while-editing" />
      {names.length ? (
        <Tabs
          items={city && !q.trim() ? [...new Set([city, ...names])] : names}
          value={city}
          onChange={(v) => {
            onChange(v);
            set('');
          }}
        />
      ) : (
        <Copy>{t('Bu isimde bir il bulunamadı.')}</Copy>
      )}
    </View>
  );
}
