import { useState } from 'react';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, View, Text, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../../context/AuthContext';
import { usePremium } from '../../context/PremiumContext';
import { useDiscovery } from '../../context/DiscoveryContext';
import { PremiumPanel } from '../../components/PremiumPanel';
import { Scout } from '../../components/AnimatedArtwork';
import { provinces } from '../../data/provinces';
import { titles, type Page } from './JourneyLink';
import { Button, Copy, Panel, CityPicker } from './UI';
import { Passport, Recap } from './Passport';
import { CityTools } from './CityTools';
import { Expenses, LocationSharing } from './Group';
import { Community } from './Community';
import { Movie } from './Movie';

const menus = {
  trips: ['expenses', 'nearby', 'planner', 'offline', 'movie', 'market', 'passport', 'plus'],
  passport: ['recap', 'movie', 'planner', 'offline', 'market', 'plus'],
  social: ['nearby', 'market', 'movie', 'expenses'],
} as const;
const icons = {
  expenses: 'wallet-outline',
  nearby: 'locate-outline',
  planner: 'sparkles-outline',
  offline: 'cloud-download-outline',
  movie: 'film-outline',
  market: 'storefront-outline',
  passport: 'ribbon-outline',
  plus: 'diamond-outline',
  recap: 'calendar-outline',
} as const;
export function Hub({
  page,
  go,
  visited,
  openProfile,
}: {
  page: Page;
  openProfile: (handle: string) => void;
  visited?: { plate: number }[];
  go: (p: Page) => void;
}) {
  const { account } = useAuth(),
    { region } = useDiscovery(),
    { status, active } = usePremium();
  const [city, setCity] = useState(provinces.find((p) => region.includes(p.name))?.name ?? 'İstanbul');
  const owner = account?.id ?? 'local';
  const plus = active || (status === 'preview' && __DEV__);
  const { fontScale, width } = useWindowDimensions();
  const menu = page === 'passport' || page === 'trips' || page === 'social' ? menus[page] : [];
  return (
    <View style={{ gap: 14, paddingBottom: 24 }}>
      {page === 'trips' && (
        <LinearGradient
          colors={['#352357', '#6542B6']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ borderRadius: 26, padding: 18, flexDirection: 'row', alignItems: 'center' }}
        >
          <Text style={{ fontSize: 25, color: '#FFF', fontWeight: '800', flex: 1 }}>
            Birlikte planla, anıları sakla.
          </Text>
          <Scout scene="luggage" size={104} />
        </LinearGradient>
      )}
      {page === 'passport' && <Passport visited={visited} owner={owner} city={city} setCity={setCity} />}
      {page === 'recap' && <Recap />}
      {page === 'expenses' && <Expenses owner={owner} />}
      {page === 'nearby' && <LocationSharing />}
      {page === 'movie' && <Movie />}
      {page === 'social' && (
        <Button title="Arkadaşımla konum paylaş" icon="locate-outline" light onPress={() => go('nearby')} />
      )}
      {(page === 'market' || page === 'social') && (
        <Community openProfile={openProfile} market={page === 'market'} city={city} setCity={setCity} />
      )}
      {(page === 'offline' || page === 'planner') &&
        (plus ? (
          <>
            {!active && <Copy>Plus geliştirici önizlemesi · Ücret alınmaz.</Copy>}
            <CityPicker city={city} onChange={setCity} />
            <CityTools key={city + owner} city={city} owner={owner} offline={page === 'offline'} />
          </>
        ) : (
          <Panel title="Orvian Plus">
            <Copy>Şehir paketleri, akıllı planlama ve reklamsız keşif.</Copy>
            <Button title="Üyeliği incele" onPress={() => go('plus')} />
          </Panel>
        ))}
      {page === 'plus' && (
        <>
          <Copy>Şehir paketleri, akıllı planlama ve reklamsız keşif.</Copy>
          <PremiumPanel />
        </>
      )}
      {!!menu.length && (
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          {menu.map((p, i) => {
            if (p === 'nearby' && page === 'social') return null;
            const [bg, tint] = [
              ['#EFE9FF', '#5433A3'],
              ['#E3F4ED', '#146354'],
              ['#FDEBDF', '#834225'],
              ['#E6EFFD', '#2C508A'],
            ][(i + Math.floor(i / 2)) % 4];
            return (
              <Pressable
                accessibilityRole="button"
                key={p}
                onPress={() => go(p)}
                style={({ pressed }) => ({
                  opacity: pressed ? 0.72 : 1,
                  width: fontScale > 1.3 || width < 345 ? '100%' : '48%',
                  flexGrow: 1,
                  padding: 15,
                  borderRadius: 22,
                  borderColor: '#FFF',
                  borderWidth: 1,
                  backgroundColor: bg,
                  gap: 14,
                })}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Ionicons color={tint} size={25} name={icons[p]} />
                  <Ionicons color={tint} size={17} name="arrow-forward" />
                </View>
                <Text style={{ fontWeight: '700', fontSize: 16, letterSpacing: -0.3, color: '#241B3B' }}>
                  {titles[p]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}
