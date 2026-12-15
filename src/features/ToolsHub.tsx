import { useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Keyboard, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { SpringPressable } from '../components/motion';
import { Sheet } from '../components/Sheet';
import { TravelMaterial, TravelPanel, travel } from '../components/TravelUI';
import type { Place } from '../data/places';
import { lordicons } from '../data/lordicons';
import type { LordiconKey } from '../data/lordicons';
import { haptics } from '../services/haptics';
import { AirQualityTool, GoldenHourTool } from './daylight';
import { RandomDiscoveryTool, WorldClockTool } from './fun';
import { AudioGuideTool, PhrasebookTool, RegionalFoodTool } from './guide';
import { UnitsTool } from './money';
import { EmergencyTool, NearbyEssentialsTool, ShareLocationTool } from './safety';

import { t, tx } from '../i18n';
type ToolProps = { onOpenPlace?: (place: Place) => void; onDirections?: (target: { name: string; latitude: number; longitude: number }) => void };
type Tool = { id: string; title: string; subtitle: string; icon: LordiconKey; group: 'Keşif' | 'Planlama' | 'Güvenlik'; component: ComponentType<ToolProps> };

/** Araçlar: 11 özellik (3 Aralık 2026 sadeleştirme: anı, para ve kopya planlama araçları kaldırıldı). Her biri kendi dosyasında, verisi cihazda (roamly.tool.*). */
export const tools: Tool[] = [
  { id: 'random', title: 'Bugün nereye?', subtitle: 'Yakında rastgele bir keşif', icon: 'target', group: 'Keşif', component: RandomDiscoveryTool },
  { id: 'audio', title: 'Sesli rehber', subtitle: 'Sesli keşifler ve yer özetleri', icon: 'consultation', group: 'Keşif', component: AudioGuideTool },
  { id: 'food', title: 'Yöresel lezzetler', subtitle: 'İl il ne yenir?', icon: 'tea', group: 'Keşif', component: RegionalFoodTool },
  { id: 'golden', title: 'Altın saat', subtitle: 'Fotoğraf için en güzel ışık', icon: 'clockTime', group: 'Keşif', component: GoldenHourTool },
  { id: 'air', title: 'Hava kalitesi ve UV', subtitle: 'Dışarı çıkmadan önce', icon: 'eye', group: 'Keşif', component: AirQualityTool },
  { id: 'phrases', title: 'Cep sözlüğü', subtitle: '5 dilde sesli ifadeler', icon: 'chat', group: 'Planlama', component: PhrasebookTool },
  { id: 'clocks', title: 'Dünya saatleri', subtitle: 'Saat farklarını gör', icon: 'clock', group: 'Planlama', component: WorldClockTool },
  { id: 'units', title: 'Birim çevirici', subtitle: 'km, mil, °C, °F…', icon: 'layers', group: 'Planlama', component: UnitsTool },
  { id: 'nearby', title: 'Yakınımda', subtitle: 'Eczane, ATM, tuvalet, su', icon: 'search', group: 'Güvenlik', component: NearbyEssentialsTool },
  { id: 'emergency', title: 'Acil durum', subtitle: '112 ve konumun', icon: 'warning', group: 'Güvenlik', component: EmergencyTool },
  { id: 'share', title: 'Konumumu paylaş', subtitle: 'Tek dokunuşla gönder', icon: 'share', group: 'Güvenlik', component: ShareLocationTool },
];

function Tile({ tool, divided, onPress }: { tool: Tool; divided: boolean; onPress: () => void }) {
  return <SpringPressable accessibilityRole="button" accessibilityLabel={tool.title + ', ' + tool.subtitle} scaleTo={0.97}
    onPress={() => { haptics.light(); onPress(); }} style={[styles.tile, divided && styles.divided]}>
    <View style={styles.tileIcon}><Ionicons name={lordicons[tool.icon].fallback} size={21} color={travel.ink} /></View>
    <View style={styles.tileCopy}>
      <Text style={styles.tileTitle}>{tx(tool.title)}</Text>
      <Text style={styles.tileSub}>{tx(tool.subtitle)}</Text>
    </View>
    <Ionicons name="chevron-forward" size={16} color={travel.muted} />
  </SpringPressable>;
}

const groups = ['Keşif', 'Planlama', 'Güvenlik'] as const;

export function TravelToolsSheet({ visible, onClose, onOpenPlace, onDirections }: ToolProps & { visible: boolean; onClose: () => void }) {
  const [open, setOpen] = useState<Tool>();
  const [query, setQuery] = useState('');
  const afterDismiss = useRef<(() => void) | undefined>(undefined);
  const match = normalizeSearch(query);
  const shown = match ? tools.filter((tool) => normalizeSearch(tool.title + ' ' + tool.subtitle + ' ' + tool.group).includes(match)) : tools;
  const Active = open?.component;

  function clear() {
    setOpen(undefined);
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

  return <Sheet appearance="minimal" title={open?.title ?? 'Gezgin araçları'} visible={visible} onClose={() => close()} onDismiss={finishDismiss} avoidKeyboard
    onBack={open ? () => setOpen(undefined) : undefined} swipeToClose>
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
            {items.map((tool, index) => <Tile key={tool.id} tool={tool} divided={index < items.length - 1} onPress={() => setOpen(tool)} />)}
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
  tileIcon: { width: 37, height: 37, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  tileCopy: { flex: 1, minWidth: 0, gap: 2 },
  tileTitle: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  tileSub: { color: travel.muted, fontSize: 13, lineHeight: 18 },
});
