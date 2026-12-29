import { Ionicons } from '@react-native-vector-icons/ionicons';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Keyboard, Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from './Pressable';
import type { Place } from '../data/places';
import { normalizeSearch } from '../data/searchCatalog';
import type { IconName } from '../icons';
import { isInTurkey } from '../data/turkeyBorder';
import { searchAddresses, searchGlobalLocations } from '../services/geocoding';
import type { GeoPoint } from '../services/geocoding';
import { useStored } from '../features/storage';
import { indexPlaces, searchCoordinate, searchLocations, searchPlaces } from '../services/searchIndex';
import type { SearchLocation } from '../services/searchIndex';
import { colors, radius, spacing, type } from '../theme';
import { DiscoveryRow } from './DiscoveryRow';
import { ActionButton, IconButton, ui } from './ScreenKit';
import { Sheet } from './Sheet';
import { TravelButton, TravelIconButton, travel } from './TravelUI';

import { t, tx, tParts, tType } from '../i18n';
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
  /** Haritadaki arama: yalnız Türkiye'deki şehir ve bölgeler (harita şimdilik yalnız Türkiye). */
  turkeyOnly?: boolean;
  /** Aramadaki X'e basılınca (ör. rota varışı: yazı silinince varış da rotadan kalkar). */
  onClear?: () => void;
};

export function SearchSheet({ title, visible, onClose, onDismiss, appearance, ...content }: Props) {
  return (
    <Sheet title={title} visible={visible} onClose={onClose} onDismiss={onDismiss} appearance={appearance} swipeToClose>
      {visible ? <MinimalSearch.Provider value={appearance === 'minimal'}><SearchContent {...content} /></MinimalSearch.Provider> : null}
    </Sheet>
  );
}

function SearchContent({ placeholder = 'Şehir, müze, yer veya adres', initialQuery = '', region, places, savedIds,
  onSave, onPlace, onLocation, emptyContent, leadingAction, near, turkeyOnly = false, onClear }: Omit<Props, 'title' | 'visible' | 'onClose' | 'onDismiss' | 'appearance'>) {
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
  const typed = searchCoordinate(term);
  const abroad = Boolean(turkeyOnly && typed && !isInTurkey(typed));
  const coordinate = abroad ? null : typed;
  // Son aramalar bütün ekranlarda ortak: yurt dışı gezisi için aranan şehir haritada ve rotada önerilmez.
  const recentHere = useMemo(() => turkeyOnly ? recent.filter((item) => isInTurkey(item.point)) : recent, [recent, turkeyOnly]);
  const ready = normalizeSearch(term).length >= 2;
  const localLocations = useMemo(() => coordinate === undefined ? searchLocations(term, locationsLimit + 1, turkeyOnly) : [],
    [coordinate, locationsLimit, term, turkeyOnly]);
  const nearKey = near ? near.latitude.toFixed(2) + ',' + near.longitude.toFixed(2) : '';
  const localPlaces = useMemo(() => coordinate === undefined ? searchPlaces(term, index, region, placesLimit + 1, near, turkeyOnly) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coordinate, index, placesLimit, region, term, nearKey, turkeyOnly]);

  const coordinateNotice = abroad ? 'Şimdilik yalnız Türkiye' : 'Enlem −90 ile 90, boylam −180 ile 180 arasında olmalı.';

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
    // Ortak Photon sunucusu yalnız seyrek aramaya izin veriyor: her duraksamada değil, yazma durunca sorulur.
    }, 500);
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
      if (!results.length) setNotice(t('İnternette sonuç bulunamadı. Aramaya il ya da ilçe adı ekleyebilirsin.'));
    } catch {
      if (!controller.signal.aborted) setNotice(t('Çevrimiçi aramaya ulaşılamadı. Cihazdaki sonuçları kullanabilir veya tekrar deneyebilirsin.'));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function submit() {
    if (coordinate) {
      selectLocation({ id: 'coordinate-' + term, name: term, subtitle: 'Koordinat', country: '', fullName: term,
        point: coordinate, kind: 'coordinate', span: 0.04 });
    } else if (coordinate === null) {
      setNotice(coordinateNotice);
    } else if (live[0] && !localLocations.length) {
      selectLocation(live[0]);
    } else if (ready && !localLocations.length && !localPlaces.length) {
      void searchOnline();
    } else {
      Keyboard.dismiss();
    }
  }

  return (
    <View style={[styles.content, minimal && styles.neutralContent]}>
      <View style={[styles.field, minimal && styles.neutralField]}>
        <Ionicons name="search-outline" size={21} color={minimal ? travel.pine : colors.greenDark} />
        <TextInput ref={input} autoFocus autoCorrect={false} selectTextOnFocus={Boolean(initialQuery)}
          accessibilityLabel={tx(placeholder)} placeholder={tx(placeholder)} placeholderTextColor={minimal ? travel.faint : colors.muted}
          style={[styles.input, minimal && styles.neutralInput]} value={query} onChangeText={change} returnKeyType="search" onSubmitEditing={submit} maxLength={120} />
        {query ? <ClearButton icon="close-circle-outline" label={t('Aramayı temizle')} onPress={() => { change(''); onClear?.(); input.current?.focus(); }} /> : null}
      </View>
      {leadingAction ? (minimal ? <View style={styles.leading}>{leadingAction}</View> : leadingAction) : null}
      {!term && recentHere.length ? <SearchGroup title={t('Son aramalar')} action={<Pressable accessibilityRole="button"
        accessibilityLabel={t('Son aramaları temizle')} onPress={() => setRecent([])} hitSlop={8}
        style={minimal ? styles.clearHistory : undefined}>
        <Text style={[styles.moreLabel, minimal && styles.neutralLink]}>{t('Temizle')}</Text></Pressable>}>
        {recentHere.map((result, index) => <SearchResultRow key={result.id + index} title={result.name} detail={result.subtitle}
          icon="time-outline" divided={index < recentHere.length - 1} onPress={() => selectLocation(result)} />)}
      </SearchGroup> : null}
      {!term ? emptyContent : null}
      {coordinate ? <View style={minimal ? styles.leading : undefined}>
        <SearchResultRow title={term} detail={t('Koordinatı kullan')} icon="locate-outline" onPress={submit} />
      </View> : null}
      {coordinate === null && !notice ? <Text style={[ui.muted, minimal && styles.neutralNotice]}>{tx(coordinateNotice)}</Text> : null}
      {localLocations.length ? <SearchGroup title={t('Şehirler ve bölgeler')}>
        {localLocations.slice(0, locationsLimit).map((result, index) => (
          <SearchResultRow key={result.id} title={result.kind === 'region' ? tType(result.name) : result.name} detail={result.subtitle}
            icon={result.kind === 'country' ? 'globe-outline' : result.kind === 'region' ? 'map-outline' : 'location-outline'}
            divided={index < Math.min(localLocations.length, locationsLimit) - 1} onPress={() => selectLocation(result)} />
        ))}
        {localLocations.length > locationsLimit ? <MoreResults title={t('Daha fazla konum')} onPress={() => setLocationsLimit((count) => count + 6)} /> : null}
      </SearchGroup> : null}
      {localPlaces.length ? <SearchGroup title={t('Keşif noktaları')}>
        {localPlaces.slice(0, placesLimit).map((place, index) => (
          <DiscoveryRow key={place.id} place={place} saved={saved.has(place.id)} minimal={minimal}
            last={index === Math.min(localPlaces.length, placesLimit) - 1} onOpen={() => selectPlace(place)}
            onSave={onSave ? () => onSave(place) : undefined} />
        ))}
        {localPlaces.length > placesLimit ? <MoreResults title={t('Daha fazla yer')} onPress={() => setPlacesLimit((count) => count + 8)} /> : null}
      </SearchGroup> : null}
      {live.length || liveBusy ? <SearchGroup title={t('Adresler ve işletmeler')}
        action={liveBusy ? <View style={styles.loading} accessibilityLiveRegion="polite">
          {minimal ? <ActivityIndicator size="small" color={travel.pine} /> : null}
          <Text style={[ui.muted, minimal && styles.neutralMuted]}>{t('Aranıyor…')}</Text>
        </View> : undefined}>
        {live.map((result, index) => <SearchResultRow key={result.id} title={result.name} detail={result.subtitle}
          icon={(result.icon ?? 'location-outline') as IconName} divided={index < live.length - 1} onPress={() => selectLocation(result)} />)}
        {live.length ? <Text accessibilityRole="link" onPress={() => { void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined); }}
          style={[styles.credit, minimal && styles.neutralCredit]}>{t('Adresler: Photon · © OpenStreetMap katkıcıları')}</Text> : null}
      </SearchGroup> : null}
      {ready && coordinate === undefined && !localLocations.length && !localPlaces.length && !live.length && !liveBusy && !searched && !busy && !notice
        ? <Text style={[ui.muted, minimal && styles.neutralNotice]}>{t('Eşleşme yok. Daha geniş bir arama için internette ara.')}</Text> : null}
      {notice ? <Text style={[ui.muted, minimal && styles.neutralNotice]} accessibilityLiveRegion="polite">{tx(notice)}</Text> : null}
      {ready && coordinate === undefined && !searched && !liveBusy ? (
        <OnlineAction secondary title={busy ? t('İnternette aranıyor…') : t('İnternette ara')} icon="globe-outline" busy={busy} onPress={() => { void searchOnline(); }} />
      ) : null}
      {online.length ? <SearchGroup title={t('İnternet sonuçları')}>
        {online.map((result, index) => <SearchResultRow key={result.id} title={result.name} detail={result.subtitle}
          icon="location-outline" divided={index < online.length - 1} onPress={() => selectLocation(result)} />)}
        <Text accessibilityRole="link" onPress={() => { void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined); }}
          style={[styles.credit, minimal && styles.neutralCredit]}>{t('© OpenStreetMap katkıcıları')}</Text>
      </SearchGroup> : null}
      <Text accessibilityRole="link" onPress={() => { void Linking.openURL('https://www.geonames.org/export/').catch(() => undefined); }}
        style={[styles.credit, minimal && styles.neutralCredit]}>{t('Çevrimdışı konum dizini © GeoNames')}</Text>
    </View>
  );
}

function MoreResults({ title, onPress }: { title: string; onPress: () => void }) {
  const minimal = useContext(MinimalSearch);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.more, minimal && styles.neutralDivider, pressed && ui.pressed]}>
      <Text style={[styles.moreLabel, minimal && styles.neutralLink]}>{tx(title)}</Text>
      <Ionicons name="chevron-down" size={16} color={minimal ? travel.pine : colors.greenDark} />
    </Pressable>
  );
}

export function SearchGroup({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  const minimal = useContext(MinimalSearch);
  return (
    <View style={styles.group}>
      <View style={[styles.groupHead, minimal && styles.neutralGroupHead]}>
        <Text accessibilityRole="header" style={[styles.groupTitle, minimal && styles.neutralGroupTitle]}>{tx(title)}</Text>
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
    <Pressable accessibilityRole="button" accessibilityLabel={[tx(title), detail && tParts(detail)].filter(Boolean).join(', ')} onPress={onPress}
      style={({ pressed }) => [styles.result, minimal && styles.neutralResult, divided && styles.divided, divided && minimal && styles.neutralDivider, pressed && ui.pressed]}>
      <View style={[styles.icon, minimal && styles.neutralIcon]}><Ionicons name={icon} size={19} color={minimal ? travel.pine : colors.greenDark} /></View>
      <View style={ui.flex}>
        <Text style={[ui.itemTitle, minimal && styles.neutralResultTitle]}>{tx(title)}</Text>
        {detail ? <Text style={[ui.muted, minimal && styles.neutralMuted]} numberOfLines={2}>{tParts(detail)}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={15} color={minimal ? travel.faint : colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.sm },
  neutralContent: { gap: 13 },
  // Sayfanın içinde cam camın üstüne gelip grileşiyordu; kutu içerik olduğundan sonuç kartlarıyla aynı beyaz.
  neutralField: { minHeight: 56, borderRadius: 28, borderCurve: 'continuous', borderColor: '#FFFFFFF0', backgroundColor: '#FFFFFFDB', boxShadow: '0px 4px 16px #1C10350F' },
  neutralInput: { color: travel.ink, paddingVertical: 9 },
  leading: { borderRadius: 20, borderCurve: 'continuous', backgroundColor: travel.mint, borderWidth: 1, borderColor: '#FFFFFFD9' },
  neutralGroupHead: { paddingHorizontal: 4 },
  neutralGroupTitle: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '800', letterSpacing: -0.25 },
  neutralResults: { borderRadius: 22, borderCurve: 'continuous', borderColor: '#FFFFFFF0', backgroundColor: '#FFFFFFDB' },
  neutralResult: { minHeight: 59, gap: 9, paddingHorizontal: 11 },
  neutralResultTitle: { color: travel.ink, fontSize: 14, lineHeight: 19, fontWeight: '800' },
  neutralIcon: { backgroundColor: travel.subtle, borderRadius: 13 },
  neutralDivider: { borderTopColor: travel.line, borderBottomColor: travel.line },
  neutralMuted: { color: travel.muted, fontSize: 12, lineHeight: 17 },
  neutralLink: { color: travel.pine, fontWeight: '700' },
  neutralCredit: { color: travel.faint },
  neutralNotice: { paddingHorizontal: 11, paddingVertical: 9, borderRadius: 14, color: travel.muted,
    backgroundColor: travel.subtle, fontSize: 13, lineHeight: 18 },
  clearHistory: { minHeight: 34, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center',
    borderRadius: 17, backgroundColor: '#FFFFFFBE' },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 5 },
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
