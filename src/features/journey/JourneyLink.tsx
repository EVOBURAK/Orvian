import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { RootTabParamList } from '../../navigation/types';
import { memo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Sheet } from '../../components/Sheet';
export const titles = {
  passport: '81 il meydan okuması',
  trips: 'Gezi araçları',
  social: 'Gezgin meydanı',
  recap: 'Yılın özeti',
  movie: 'Anı filmi',
  offline: 'Şehir paketleri',
  expenses: 'Ortak masraflar',
  nearby: 'Canlı konum',
  market: 'Rotalar ve fırsatlar',
  plus: 'Orvian Plus',
  planner: 'Akıllı gün planı',
};
export type Page = keyof typeof titles;
const rows = {
  passport: ['ribbon-outline', 'Görevlerin, yol arkadaşın ve yıllık özetin'],
  trips: ['trail-sign-outline', 'Masraf paylaş, paket indir, film oluştur'],
  social: ['people-outline', 'Videolar, etkinlikler ve yerel rehberler'],
} as const;
export const JourneyLink = memo(function JourneyLink({
  start,
  visited,
}: {
  start: keyof typeof rows;
  visited?: { plate: number }[];
}) {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const [page, go] = useState<Page>();
  const Hub = page ? (require('./Hub') as typeof import('./Hub')).Hub : null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => go(start)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          backgroundColor: pressed ? '#E8E2FF' : '#FFFFFFED',
          borderColor: '#E7E2F5',
          borderWidth: 1,
          padding: 14,
          marginVertical: 6,
          borderRadius: 24,
        })}
      >
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 16,
            backgroundColor: '#F1EDFF',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={rows[start][0]} size={23} color="#5735AD" />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontSize: 16, color: '#211738', fontWeight: '800' }}>{titles[start]}</Text>
          <Text style={{ color: '#685E79', fontSize: 13 }}>{rows[start][1]}</Text>
        </View>
        <Ionicons name="chevron-forward" size={19} color="#65567C" />
      </Pressable>
      {page && Hub && (
        <Sheet
          visible
          title={titles[page]}
          appearance="paper"
          avoidKeyboard
          onClose={() => go(undefined)}
          onBack={page === start ? undefined : () => go(start)}
        >
          <Hub
            key={page}
            page={page}
            go={go}
            visited={visited}
            openProfile={(handle) => {
              go(undefined);
              navigation.navigate('Akış', { openProfile: { handle, request: Date.now() } });
            }}
          />
        </Sheet>
      )}
    </>
  );
});
