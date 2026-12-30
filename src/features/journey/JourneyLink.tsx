import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { RootTabParamList } from '../../navigation/types';
import { memo, useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Sheet } from '../../components/Sheet';
import { t } from '../../i18n';
import { getPlaceCoordinates } from '../../data/places';
import { accountNeeded } from '../../services/accountGate';
import { JellyGlyph } from '../../components/JellyIcon';
export const titles = {
  passport: '81 il yolculuğu',
  trips: 'Gezi araçları',
  social: 'Gezgin meydanı',
  recap: 'Yılın özeti',
  movie: 'Anı filmi',
  offline: 'Şehir paketleri',
  expenses: 'Ortak masraflar',
  nearby: 'Canlı konum',
  market: 'Rotalar ve fırsatlar',
  planner: 'Akıllı gün planı',
};
export type Page = keyof typeof titles;
const rows = {
  passport: ['ribbon-outline', 'Gittiğin illerin kilidini aç'],
  trips: ['briefcase-outline', 'Masraf paylaş, paket indir, film oluştur'],
  social: ['people-outline', 'Rotalar, etkinlikler ve yerel rehberler'],
} as const;
export const JourneyLink = memo(function JourneyLink({
  start,
  visited,
  children,
}: {
  /** Verilirse hazır satır yerine bu çizilir; `open` sayfayı açar. */
  children?: (open: () => void) => ReactNode;
  start: keyof typeof rows;
  visited?: { plate: number }[];
}) {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const [page, go] = useState<Page>();
  const open = useCallback(() => { if (!accountNeeded(start === 'trips' ? 'tools' : 'journey')) go(start); }, [start]);
  const Hub = page ? (require('./Hub') as typeof import('./Hub')).Hub : null;
  return (
    <>
      {children ? children(open) : <Pressable
        accessibilityRole="button"
        onPress={open}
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
          <JellyGlyph name={rows[start][0]} size={24} color="#5735AD" />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontSize: 16, color: '#211738', fontWeight: '800' }}>{t(titles[start])}</Text>
          <Text style={{ color: '#685E79', fontSize: 13 }}>{t(rows[start][1])}</Text>
        </View>
        <Ionicons name="chevron-forward" size={19} color="#65567C" />
      </Pressable>}
      {page && Hub && (
        <Sheet
          visible
          title={t(titles[page])}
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
            onMove={({ place, directions }) => {
              go(undefined);
              const point = getPlaceCoordinates(place);
              navigation.navigate('Harita', directions && point ? { directionsTo: { name: place.name, ...point } } : { focusPlace: place, focusRequest: Date.now() });
            }}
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
