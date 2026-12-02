import { Ionicons } from '@react-native-vector-icons/ionicons';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Keyboard, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Place } from '../data/places';
import { normalizeSearch } from '../data/searchCatalog';
import type { IconName } from '../icons';
import { searchAddresses, searchGlobalLocations } from '../services/geocoding';
import type { GeoPoint } from '../services/geocoding';
import { useStored } from '../features/storage';
import { indexPlaces, searchCoordinate, searchLocations, searchPlaces } from '../services/searchIndex';
import type { SearchLocation } from '../services/searchIndex';
import { colors, radius, spacing, type } from '../theme';
import { DiscoveryRow } from './DiscoveryRow';
import { ActionButton, IconButton, ui } from './ScreenKit';
import { Sheet } from './Sheet';
import { TravelButton, TravelIconButton, TravelMaterial, travel } from './TravelUI';

const MinimalSearch = createContext(false);

type Props = {
  title: string;
  visible: boolean;
  placeholder?: string;
  initialQuery?: string;
  appearance?: 'minimal';
  region?: string;
  places: Place[];
  savedIds?: readonly string[];
  onSave?: (place: Place) => void;
  onClose: () => void;
  onDismiss?: () => void;
  onPlace: (place: Place) => void;
  onLocation: (location: SearchLocation) => void;
  emptyContent?: ReactNode;
  leadingAction?: ReactNode;
  /** Yakındaki adres/işletme sonuçlarını öne çıkarmak için (kullanıcının konumu ya da bölge). */
  near?: GeoPoint;
};

export function SearchSheet({ title, visible, onClose, onDismiss, appearance, ...content }: Props) {
  return (
    <Sheet title={title} visible={visible} onClose={onClose} onDismiss={onDismiss} appearance={appearance} swipeToClose>
      {visible ? <MinimalSearch.Provider value={appearance === 'minimal'}><SearchContent {...content} /></MinimalSearch.Provider> : null}
    </Sheet>
  );
}

function SearchContent({ placeholder = 'Şehir, müze, yer veya adres', initialQuery = '', region, places, savedIds,
  onSave, onPlace, onLocation, emptyContent, leadingAction, near }: Omit<Props, 'title' | 'visible' | 'onClose' | 'onDismiss' | 'appearance'>) {
  // Yazarken adres/işletme/mahalle araması (Photon). Eskiden internet araması yalnızca "Ara"ya basınca ve cihazda
  // hiçbir eşleşme yokken çalışıyordu: kelime bir şehre benzediğinde dükkân/sokak hiç aranmıyordu.
  const minimal = useContext(MinimalSearch);
  const ClearButton = minimal ? TravelIconButton : IconButton;
  const OnlineAction = minimal ? TravelButton : ActionButton;
  const [live, setLive] = useState<SearchLocation[]>([]);
  const [liveBusy, setLiveBusy] = useState(false);
  const [recent, setRecent] = useStored<SearchLocation[]>('search.recent', []);
  const [query, setQuery] = useState(initialQuery);
  const [locationsLimit, setLocationsLimit] = useState(6);
  const [placesLimit, setPlacesLimit] = useState(8);
  const [online, setOnline] = useState<SearchLocation[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [searched, setSearched] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const index = useMemo(() => indexPlaces(places), [places]);
  const saved = useMemo(() => new Set(savedIds ?? []), [savedIds]);
  const term = query.trim();
  const coordinate = searchCoordinate(term);
  const ready = normalizeSearch(term).length >= 2;
  const localLocations = useMemo(() => coordinate === undefined ? searchLocations(term, locationsLimit + 1) : [],
    [coordinate, locationsLimit, term]);
  const localPlaces = useMemo(() => coordinate === undefined ? searchPlaces(term, index, region, placesLimit + 1) : [],
    [coordinate, index, placesLimit, region, term]);

  function change(value: string) {
    request.current?.abort();
    setQuery(value);
    setOnline([]);
    setNotice('');
    setBusy(false);
    setSearched(false);
    setLocationsLimit(6);
    setPlacesLimit(8);
  }

  function selectLocation(location: SearchLocation) {
    request.current?.abort();
    Keyboard.dismiss();
    if (location.kind !== 'coordinate') {
      setRecent((list) => [location, ...list.filter((item) => item.id !== location.id
        && !(item.name === location.name && Math.abs(item.point.latitude - location.point.latitude) < 0.0005))].slice(0, 8));
    }
    onLocation(location);
  }

  useEffect(() => {
    setLive([]);
    if (coordinate !== undefined || normalizeSearch(term).length < 3) { setLiveBusy(false); return; }
    const controller = new AbortController();
    setLiveBusy(true);
    const timer = setTimeout(() => {
      searchAddresses(term, near, controller.signal)
        .then((results) => { if (!controller.signal.aborted) setLive(results.map((result) => ({ ...result, kind: 'address' as const, span: 0.01 }))); })
        .catch(() => undefined)
        .finally(() => { if (!controller.signal.aborted) setLiveBusy(false); });
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term, coordinate, near?.latitude, near?.longitude]);

  function selectPlace(place: Place) {
    request.current?.abort();
    Keyboard.dismiss();
    onPlace(place);
  }

  async function searchOnline() {
    if (!ready || busy) return;
    Keyboard.dismiss();
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setNotice('');
    try {
      const results = await searchGlobalLocations(term, controller.signal);
      if (controller.signal.aborted) return;
      setOnline(results.map((result) => ({ ...result, kind: 'address', span: 0.08 })));
      setSearched(true);
      if (!results.length) setNotice('İnternette sonuç bulunamadı. Aramaya şehir ya da ülke ekleyebilirsin.');
    } catch {
      if (!controller.signal.aborted) setNotice('Çevrimiçi aramaya ulaşılamadı. Cihazdaki sonuçları kullanabilir veya tekrar deneyebilirsin.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function submit() {
    if (coordinate) {
      selectLocation({ id: 'coordinate-' + term, name: term, subtitle: 'Koordinat', country: '', fullName: term,
        point: coordinate, kind: 'coordinate', span: 0.04 });
    } else if (coordinate === null) {
      setNotice('Enlem −90 ile 90, boylam −180 ile 180 arasında olmalı.');
    } else if (live[0] && !localLocations.length) {
      selectLocation(live[0]);
    } else if (ready && !localLocations.length && !localPlaces.length) {
      void searchOnline();
    } else {
      Keyboard.dismiss();
    }
  }

  return (
    <View style={styles.content}>
      <View style={[styles.field, minimal && styles.neutralField]}>
        {minimal ? <TravelMaterial radius={26} /> : null}
        <Ionicons name="search-outline" size={20} color={minimal ? travel.ink : colors.greenDark} />
        <TextInput ref={input} autoFocus autoCorrect={false} selectTextOnFocus={Boolean(initialQuery)}
          accessibilityLabel={placeholder} placeholder={placeholder} placeholderTextColor={colors.muted}
          style={styles.input} value={query} onChangeText={change} returnKeyType="search" onSubmitEditing={submit} maxLength={120} />
        {query ? <ClearButton icon="close-circle-outline" label="Aramayı temizle" onPress={() => { change(''); input.current?.focus(); }} /> : null}
      </View>
      {leadingAction}
      {!term && recent.length ? <SearchGroup title="Son aramalar" action={<Pressable accessibilityRole="button" onPress={() => setRecent([])} hitSlop={8}>
        <Text style={styles.moreLabel}>Temizle</Text></Pressable>}>
        {recent.map((result, index) => <SearchResultRow key={result.id + index} title={result.name} detail={result.subtitle}
          icon="time-outline" divided={index < recent.length - 1} onPress={() => selectLocation(result)} />)}
      </SearchGroup> : null}
      {!term ? emptyContent : null}
      {coordinate ? <SearchResultRow title={term} detail="Koordinatı kullan" icon="locate-outline" onPress={submit} /> : null}
      {coordinate === null ? <Text style={ui.muted}>Enlem −90 ile 90, boylam −180 ile 180 arasında olmalı.</Text> : null}
      {localLocations.length ? <SearchGroup title="Şehirler ve bölgeler">
        {localLocations.slice(0, locationsLimit).map((result, index) => (
          <SearchResultRow key={result.id} title={result.name} detail={result.subtitle}
            icon={result.kind === 'country' ? 'globe-outline' : result.kind === 'region' ? 'map-outline' : 'location-outline'}
            divided={index < Math.min(localLocations.length, locationsLimit) - 1} onPress={() => selectLocation(result)} />
        ))}
        {localLocations.length > locationsLimit ? <MoreResults title="Daha fazla konum" onPress={() => setLocationsLimit((count) => count + 6)} /> : null}
      </SearchGroup> : null}
      {live.length || liveBusy ? <SearchGroup title="Adresler ve işletmeler"
        action={liveBusy ? <Text style={ui.muted}>aranıyor…</Text> : undefined}>
        {live.map((result, index) => <SearchResultRow key={result.id} title={result.name} detail={result.subtitle}
          icon={(result.icon ?? 'location-outline') as IconName} divided={index < live.length - 1} onPress={() => selectLocation(result)} />)}
        {live.length ? <Text accessibilityRole="link" onPress={() => { void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined); }}
          style={styles.credit}>Adresler: Photon · © OpenStreetMap katkıcıları</Text> : null}
      </SearchGroup> : null}
      {localPlaces.length ? <SearchGroup title="Keşif noktaları">
        {localPlaces.slice(0, placesLimit).map((place, index) => (
          <DiscoveryRow key={place.id} place={place} saved={saved.has(place.id)} minimal={minimal}
            last={index === Math.min(localPlaces.length, placesLimit) - 1} onOpen={() => selectPlace(place)}
            onSave={onSave ? () => onSave(place) : undefined} />
        ))}
        {localPlaces.length > placesLimit ? <MoreResults title="Daha fazla yer" onPress={() => setPlacesLimit((count) => count + 8)} /> : null}
      </SearchGroup> : null}
      {ready && coordinate === undefined && !localLocations.length && !localPlaces.length && !live.length && !liveBusy && !searched && !busy && !notice
        ? <Text style={ui.muted}>Eşleşme yok. Daha geniş bir arama için internette ara.</Text> : null}
      {notice ? <Text style={ui.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
      {ready && coordinate === undefined && !searched && !liveBusy ? (
        <OnlineAction secondary title={busy ? 'İnternette aranıyor…' : 'İnternette ara'} icon="globe-outline" busy={busy} onPress={() => { void searchOnline(); }} />
      ) : null}
      {online.length ? <SearchGroup title="İnternet sonuçları">
        {online.map((result, index) => <SearchResultRow key={result.id} title={result.name} detail={result.subtitle}
          icon="location-outline" divided={index < online.length - 1} onPress={() => selectLocation(result)} />)}
        <Text accessibilityRole="link" onPress={() => { void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined); }}
          style={styles.credit}>© OpenStreetMap katkıcıları</Text>
      </SearchGroup> : null}
      <Text accessibilityRole="link" onPress={() => { void Linking.openURL('https://www.geonames.org/export/').catch(() => undefined); }}
        style={styles.credit}>Çevrimdışı konum dizini © GeoNames</Text>
    </View>
  );
}

function MoreResults({ title, onPress }: { title: string; onPress: () => void }) {
  const minimal = useContext(MinimalSearch);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.more, pressed && ui.pressed]}>
      <Text style={[styles.moreLabel, minimal && styles.neutralText]}>{title}</Text>
      <Ionicons name="chevron-down" size={16} color={minimal ? travel.ink : colors.greenDark} />
    </Pressable>
  );
}

export function SearchGroup({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  const minimal = useContext(MinimalSearch);
  return (
    <View style={styles.group}>
      <View style={styles.groupHead}>
        <Text accessibilityRole="header" style={styles.groupTitle}>{title}</Text>
        {action}
      </View>
      <View style={[styles.results, minimal && styles.neutralResults]}>{children}</View>
    </View>
  );
}

export function SearchResultRow({ title, detail, icon, divided, onPress }: {
  title: string; detail?: string; icon: IconName; divided?: boolean; onPress: () => void;
}) {
  const minimal = useContext(MinimalSearch);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[title, detail].filter(Boolean).join(', ')} onPress={onPress}
      style={({ pressed }) => [styles.result, divided && styles.divided, pressed && ui.pressed]}>
      <View style={[styles.icon, minimal && styles.neutralIcon]}><Ionicons name={icon} size={19} color={minimal ? travel.ink : colors.greenDark} /></View>
      <View style={ui.flex}>
        <Text style={ui.itemTitle}>{title}</Text>
        {detail ? <Text style={ui.muted} numberOfLines={2}>{detail}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={15} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.sm },
  neutralField: { minHeight: 52, borderRadius: 26, borderCurve: 'continuous', backgroundColor: 'transparent', borderColor: 'transparent' },
  neutralResults: { borderRadius: 24, borderCurve: 'continuous', borderColor: '#FFFFFFCF', backgroundColor: '#FCFEFCDD' },
  neutralIcon: { backgroundColor: travel.subtle, borderRadius: 17 },
  neutralText: { color: travel.ink },
  field: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.md, paddingRight: 6,
    minHeight: 54, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  input: { flex: 1, minWidth: 0, minHeight: 48, color: colors.ink, fontSize: 16, paddingVertical: spacing.xs },
  group: { gap: spacing.xs },
  groupHead: { minHeight: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  groupTitle: { ...type.headline, flex: 1, color: colors.ink },
  results: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface },
  result: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 58, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mint },
  credit: { ...type.caption, color: colors.muted, fontSize: 11, paddingHorizontal: spacing.xs, paddingVertical: spacing.xxs },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  moreLabel: { ...type.caption, color: colors.greenDark, fontWeight: '600' },
});
