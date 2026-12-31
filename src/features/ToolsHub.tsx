import { useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Keyboard, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { JellyIcon } from '../components/JellyIcon';
import { SpringPressable } from '../components/motion';
import { Sheet } from '../components/Sheet';
import { TravelMaterial, TravelPanel, travel } from '../components/TravelUI';
import { useAuth } from '../context/AuthContext';
import type { Place } from '../data/places';
import type { JellyName } from '../data/jelly';
import { accountNeeded } from '../services/accountGate';
import { haptics } from '../services/haptics';
import { AirQualityTool, GoldenHourTool } from './daylight';
import { RandomDiscoveryTool, WorldClockTool } from './fun';
import { AudioGuideTool, PhrasebookTool, RegionalFoodTool } from './guide';
import { MeetUpTool } from './meet';
import { ModelTourTool } from './models3d';
import { UnitsTool } from './money';
import { ReachTool } from './reach';
import { EmergencyTool, NearbyEssentialsTool, ShareLocationTool } from './safety';

import { t, tx } from '../i18n';
type ToolProps = { onOpenPlace?: (place: Place) => void; onDirections?: (target: { name: string; latitude: number; longitude: number }) => void };
type Tool = { id: string; title: string; subtitle: string; icon: JellyName; group: 'Keşif' | 'Planlama' | 'Güvenlik'; component: ComponentType<ToolProps> };

/** Araçlar: 14 özellik (3 Aralık 2026 sadeleştirme: anı, para ve kopya planlama araçları kaldırıldı; 27 Aralık: buluşma noktası ve süreye göre keşif). Her biri kendi dosyasında, verisi cihazda (roamly.tool.*). */
export const tools: Tool[] = [
  { id: 'random', title: 'Bugün nereye?', subtitle: 'Yakında rastgele bir keşif', icon: 'Compass', group: 'Keşif', component: RandomDiscoveryTool },
  { id: 'models', title: '3D gez', subtitle: 'Tarihî yerlerin gerçek 3D modelleri', icon: 'Layers', group: 'Keşif', component: ModelTourTool },
  { id: 'audio', title: 'Sesli rehber', subtitle: 'Sesli keşifler ve yer özetleri', icon: 'Headphones', group: 'Keşif', component: AudioGuideTool },
  { id: 'food', title: 'Yöresel lezzetler', subtitle: 'İl il ne yenir?', icon: 'Coffee', group: 'Keşif', component: RegionalFoodTool },
  { id: 'golden', title: 'Altın saat', subtitle: 'Fotoğraf için en güzel ışık', icon: 'Sun', group: 'Keşif', component: GoldenHourTool },
  { id: 'air', title: 'Hava kalitesi ve UV', subtitle: 'Dışarı çıkmadan önce', icon: 'Cloud', group: 'Keşif', component: AirQualityTool },
  { id: 'meet', title: 'Ortada buluşalım', subtitle: 'Herkese yakın buluşma noktası', icon: 'Users', group: 'Planlama', component: MeetUpTool },
  { id: 'reach', title: 'Kaç saatlik yol?', subtitle: '30 dakikadan 3 saate, gidilecek yerler', icon: 'TokenUsage', group: 'Planlama', component: ReachTool },
  { id: 'phrases', title: 'Cep sözlüğü', subtitle: '5 dilde sesli ifadeler', icon: 'Translate', group: 'Planlama', component: PhrasebookTool },
  { id: 'clocks', title: 'Dünya saatleri', subtitle: 'Saat farklarını gör', icon: 'Globe', group: 'Planlama', component: WorldClockTool },
  { id: 'units', title: 'Birim çevirici', subtitle: 'km, mil, °C, °F…', icon: 'Swap', group: 'Planlama', component: UnitsTool },
  { id: 'nearby', title: 'Yakınımda', subtitle: 'Eczane, ATM, tuvalet, su', icon: 'Search', group: 'Güvenlik', component: NearbyEssentialsTool },
  { id: 'emergency', title: 'Acil durum', subtitle: '112 ve konumun', icon: 'ShieldAlert', group: 'Güvenlik', component: EmergencyTool },
  { id: 'share', title: 'Konumumu paylaş', subtitle: 'Tek dokunuşla gönder', icon: 'Share', group: 'Güvenlik', component: ShareLocationTool },
];

function Tile({ tool, divided, locked, order, onPress }: { tool: Tool; divided: boolean; locked: boolean; order: number; onPress: () => void }) {
  return <SpringPressable accessibilityRole="button" scaleTo={0.97}
    accessibilityLabel={[t(tool.title), t(tool.subtitle), locked ? t('Hesap ister') : ''].filter(Boolean).join(', ')}
    onPress={() => { haptics.light(); onPress(); }} style={[styles.tile, divided && styles.divided]}>
    <View style={styles.tileIcon}><JellyIcon name={tool.icon} size={29} autoPlay delay={420 + order * 80} /></View>
    <View style={styles.tileCopy}>
      <Text style={styles.tileTitle}>{tx(tool.title)}</Text>
      <Text style={styles.tileSub}>{tx(tool.subtitle)}</Text>
    </View>
    <Ionicons name={locked ? 'lock-closed' : 'chevron-forward'} size={locked ? 14 : 16} color={travel.muted} />
  </SpringPressable>;
}

const groups = ['Keşif', 'Planlama', 'Güvenlik'] as const;

/** `start`: sayfa doğrudan bu araçla açılır (Geziler'deki kısayollar). */
export function TravelToolsSheet({ visible, onClose, onOpenPlace, onDirections, start }: ToolProps & { visible: boolean; onClose: () => void; start?: string }) {
  const first = start ? tools.find((tool) => tool.id === start) : undefined;
  const [open, setOpen] = useState<Tool | undefined>(first);
  const [query, setQuery] = useState('');
  const afterDismiss = useRef<(() => void) | undefined>(undefined);
  const match = normalizeSearch(query);
  const shown = match ? tools.filter((tool) => normalizeSearch([tool.title, tool.subtitle, tool.group].map((text) => text + ' ' + t(text)).join(' ')).includes(match)) : tools;
  const Active = open?.component;
  // Güvenlik araçları (acil durum, yakındaki hizmetler, konum paylaşma) üye olmadan da açıktır.
  const guest = useAuth().status === 'guest';
  const locked = (tool: Tool) => guest && tool.group !== 'Güvenlik';

  function clear() {
    setOpen(first);
    setQuery('');
  }

  function close(action?: () => void) {
    Keyboard.dismiss();
    afterDismiss.current = Platform.OS === 'ios' ? action : undefined;
    onClose();
    if (Platform.OS !== 'ios') {
      clear();
      action?.();
    }
  }

  function finishDismiss() {
    const action = afterDismiss.current;
    afterDismiss.current = undefined;
    clear();
    action?.();
  }

  return <Sheet appearance="minimal" title={t(open?.title ?? 'Gezgin araçları')} visible={visible} onClose={() => close()} onDismiss={finishDismiss} avoidKeyboard
    onBack={open && !first ? () => setOpen(undefined) : undefined}>
    {Active ? <Active onOpenPlace={onOpenPlace ? (place) => close(() => onOpenPlace(place)) : undefined}
      onDirections={onDirections ? (target) => close(() => onDirections(target)) : undefined} /> : <>
      <View style={styles.search}>
        <TravelMaterial radius={24} />
        <Ionicons name="search-outline" size={19} color={travel.muted} />
        <TextInput accessibilityLabel={t('Araç ara')} value={query} onChangeText={setQuery} placeholder={t('Araç ara')}
          placeholderTextColor={travel.muted} autoCorrect={false} returnKeyType="search" style={styles.input} />
      </View>
      {groups.map((group) => {
        const items = shown.filter((tool) => tool.group === group);
        return items.length ? <View key={group} style={styles.group}>
          <Text accessibilityRole="header" style={styles.groupLabel}>{tx(group)}</Text>
          <TravelPanel style={styles.list}>
            {items.map((tool, index) => <Tile key={tool.id} tool={tool} divided={index < items.length - 1} locked={locked(tool)} order={tools.indexOf(tool)}
              onPress={() => { if (!locked(tool) || !accountNeeded('tools')) setOpen(tool); }} />)}
          </TravelPanel>
        </View> : null;
      })}
      {shown.length ? null : <Text accessibilityLiveRegion="polite" style={styles.tileSub}>{t('Aramana uygun araç bulunamadı.')}</Text>}
    </>}
  </Sheet>;
}

function normalizeSearch(text: string) {
  return text.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('ı', 'i').trim();
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 52, paddingHorizontal: 15, borderRadius: 24, marginBottom: 17 },
  input: { color: travel.ink, fontSize: 16, flex: 1, minWidth: 0, minHeight: 47 },
  group: { gap: 8, marginBottom: 17 },
  groupLabel: { color: travel.ink, fontSize: 17, lineHeight: 22, fontWeight: '800' },
  list: { borderRadius: 24, paddingHorizontal: 12, paddingVertical: 3 },
  tile: { minHeight: 60, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 10 },
  tileIcon: { width: 37, height: 37, alignItems: 'center', justifyContent: 'center' },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  tileCopy: { flex: 1, minWidth: 0, gap: 2 },
  tileTitle: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  tileSub: { color: travel.muted, fontSize: 13, lineHeight: 18 },
});
