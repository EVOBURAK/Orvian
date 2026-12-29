import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { cents } from './logic';
import { t } from '../../i18n';
import { localLira, localNumber } from '../../i18n/routeUnits';
export function Costs({ fuel, tone }: { fuel?: number; tone: string }) {
  const [show, set] = useState(false);
  const [fees, change] = useState(['', '']);
  const values = fees.map((f) => cents(f || '0'));
  const total = Math.round((fuel || 0) * 100) + (values[0] ?? 0) + (values[1] ?? 0);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: show }}
        style={{ minHeight: 44, justifyContent: 'center' }}
        onPress={() => set(!show)}
      >
        <Text style={{ color: tone, fontWeight: '700' }}>{show ? '−' : '+'} {t('Otoyol ve köprü ücretleri')}</Text>
      </Pressable>
      {show && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {[t('Otoyol (₺)'), t('Köprü (₺)')].map((name, i) => (
            <View key={name} style={{ flex: 1 }}>
              <Text style={{ color: tone }}>{name}</Text>
              <TextInput
                accessibilityLabel={name}
                placeholder={localNumber('0,00')}
                placeholderTextColor="#717184"
                value={fees[i]}
                keyboardType="decimal-pad"
                onChangeText={(s) => change(fees.map((v, k) => (k === i ? s : v)))}
                maxLength={10}
                style={{
                  borderRadius: 14,
                  backgroundColor: '#F2F1F8',
                  paddingHorizontal: 12,
                  minHeight: 44,
                  color: '#151529',
                }}
              />
            </View>
          ))}
        </View>
      )}
      {(show || fees.some(Boolean)) && (
        <Text style={{ fontWeight: '600', color: tone, marginTop: 6 }}>
          {values.includes(null)
            ? t('Ücretleri 12,50 biçiminde gir.')
            : (fuel ? t('Yakıt dahil tahmin') : t('Yakıt hariç geçişler')) + ' · ' + localLira(total)}
        </Text>
      )}
    </View>
  );
}
