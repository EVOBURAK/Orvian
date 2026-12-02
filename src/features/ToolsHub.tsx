import { useState } from 'react';
import type { ComponentType } from 'react';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { SpringPressable } from '../components/motion';
import { Sheet } from '../components/Sheet';
import { TravelMaterial, TravelPanel, travel } from '../components/TravelUI';
import type { Place } from '../data/places';
import { lordicons } from '../data/lordicons';
import type { LordiconKey } from '../data/lordicons';
import { haptics } from '../services/haptics';
import { AirQualityTool, GoldenHourTool } from './daylight';
import { ChallengesTool, PostcardTool, RandomDiscoveryTool, RecapTool, WorldClockTool } from './fun';
import { AudioGuideTool, PhrasebookTool, RegionalFoodTool } from './guide';
import { BudgetTool, CurrencyTool, SplitTool, UnitsTool } from './money';
import { JournalTool, PackingTool, WalletTool } from './notes';
import { EmergencyTool, NearbyEssentialsTool, ShareLocationTool } from './safety';

type ToolProps = { onOpenPlace?: (place: Place) => void; onDirections?: (target: { name: string; latitude: number; longitude: number }) => void };
type Tool = { id: string; title: string; subtitle: string; icon: LordiconKey; group: 'Keşif' | 'Planlama' | 'Para' | 'Güvenlik' | 'Anı'; component: ComponentType<ToolProps> };

/** Araçlar: 20 özellik. Her biri kendi dosyasında, verisi cihazda (roamly.tool.*). */
export const tools: Tool[] = [
  { id: 'random', title: 'Bugün nereye?', subtitle: 'Yakında rastgele bir keşif', icon: 'target', group: 'Keşif', component: RandomDiscoveryTool },
  { id: 'audio', title: 'Sesli rehber', subtitle: 'Yakındaki yerleri dinle', icon: 'consultation', group: 'Keşif', component: AudioGuideTool },
  { id: 'food', title: 'Yöresel lezzetler', subtitle: 'İl il ne yenir?', icon: 'tea', group: 'Keşif', component: RegionalFoodTool },
  { id: 'golden', title: 'Altın saat', subtitle: 'Fotoğraf için en güzel ışık', icon: 'clockTime', group: 'Keşif', component: GoldenHourTool },
  { id: 'air', title: 'Hava kalitesi ve UV', subtitle: 'Dışarı çıkmadan önce', icon: 'eye', group: 'Keşif', component: AirQualityTool },
  { id: 'packing', title: 'Akıllı bavul', subtitle: 'Gezine göre liste', icon: 'basket', group: 'Planlama', component: PackingTool },
  { id: 'wallet', title: 'Rezervasyon cüzdanı', subtitle: 'Bilet, otel, PNR', icon: 'folder', group: 'Planlama', component: WalletTool },
  { id: 'phrases', title: 'Cep sözlüğü', subtitle: '5 dilde sesli ifadeler', icon: 'chat', group: 'Planlama', component: PhrasebookTool },
  { id: 'clocks', title: 'Dünya saatleri', subtitle: 'Saat farklarını gör', icon: 'clock', group: 'Planlama', component: WorldClockTool },
  { id: 'units', title: 'Birim çevirici', subtitle: 'km, mil, °C, °F…', icon: 'layers', group: 'Planlama', component: UnitsTool },
  { id: 'currency', title: 'Döviz çevirici', subtitle: 'Güncel kurlar, çevrimdışı son kur', icon: 'savings', group: 'Para', component: CurrencyTool },
  { id: 'budget', title: 'Gezi bütçesi', subtitle: 'Harcamaları takip et', icon: 'chart', group: 'Para', component: BudgetTool },
  { id: 'split', title: 'Hesap bölüş', subtitle: 'Bahşiş ve kişi başı', icon: 'arrow', group: 'Para', component: SplitTool },
  { id: 'nearby', title: 'Yakınımda', subtitle: 'Eczane, ATM, tuvalet, su', icon: 'search', group: 'Güvenlik', component: NearbyEssentialsTool },
  { id: 'emergency', title: 'Acil durum', subtitle: '112 ve konumun', icon: 'warning', group: 'Güvenlik', component: EmergencyTool },
  { id: 'share', title: 'Konumumu paylaş', subtitle: 'Tek dokunuşla gönder', icon: 'share', group: 'Güvenlik', component: ShareLocationTool },
  { id: 'journal', title: 'Seyahat günlüğü', subtitle: 'Notlar, ruh hâli, fotoğraf', icon: 'book', group: 'Anı', component: JournalTool },
  { id: 'postcard', title: 'Kartpostal', subtitle: 'Paylaşılabilir kart oluştur', icon: 'email', group: 'Anı', component: PostcardTool },
  { id: 'challenges', title: 'Görevler', subtitle: 'Başarımlar ve rozetler', icon: 'trophy', group: 'Anı', component: ChallengesTool },
  { id: 'recap', title: 'Gezi yılım', subtitle: 'Yıllık özetin', icon: 'globe', group: 'Anı', component: RecapTool },
];

function Tile({ tool, divided, onPress }: { tool: Tool; divided: boolean; onPress: () => void }) {
  return <SpringPressable accessibilityRole="button" accessibilityLabel={tool.title + ', ' + tool.subtitle} scaleTo={0.97}
    onPress={() => { haptics.light(); onPress(); }} style={[styles.tile, divided && styles.divided]}>
    <View style={styles.tileIcon}><Ionicons name={lordicons[tool.icon].fallback} size={21} color={travel.ink} /></View>
    <View style={styles.tileCopy}>
      <Text style={styles.tileTitle}>{tool.title}</Text>
      <Text style={styles.tileSub}>{tool.subtitle}</Text>
    </View>
    <Ionicons name="chevron-forward" size={16} color={travel.muted} />
  </SpringPressable>;
}

const groups = ['Keşif', 'Planlama', 'Para', 'Güvenlik', 'Anı'] as const;

export function TravelToolsSheet({ visible, onClose, onOpenPlace, onDirections }: ToolProps & { visible: boolean; onClose: () => void }) {
  const [open, setOpen] = useState<Tool>();
  const [query, setQuery] = useState('');
  const match = normalizeSearch(query);
  const shown = match ? tools.filter((tool) => normalizeSearch(tool.title + ' ' + tool.subtitle + ' ' + tool.group).includes(match)) : tools;
  const Active = open?.component;

  function close() {
    setOpen(undefined);
    setQuery('');
    onClose();
  }

  return <Sheet appearance="minimal" title={open?.title ?? 'Yol araçları'} visible={visible} onClose={close} onBack={open ? () => setOpen(undefined) : undefined} swipeToClose>
    {Active ? <Active onOpenPlace={(place) => { close(); onOpenPlace?.(place); }}
      onDirections={onDirections ? (target) => { close(); onDirections(target); } : undefined} /> : <>
      <View style={styles.search}>
        <TravelMaterial radius={24} />
        <Ionicons name="search-outline" size={19} color={travel.muted} />
        <TextInput accessibilityLabel="Araç ara" value={query} onChangeText={setQuery} placeholder="Araç ara"
          placeholderTextColor={travel.muted} autoCorrect={false} returnKeyType="search" style={styles.input} />
      </View>
      {groups.map((group) => {
        const items = shown.filter((tool) => tool.group === group);
        return items.length ? <View key={group} style={styles.group}>
          <Text accessibilityRole="header" style={styles.groupLabel}>{group}</Text>
          <TravelPanel style={styles.list}>
            {items.map((tool, index) => <Tile key={tool.id} tool={tool} divided={index < items.length - 1} onPress={() => setOpen(tool)} />)}
          </TravelPanel>
        </View> : null;
      })}
      {shown.length ? null : <Text accessibilityLiveRegion="polite" style={styles.tileSub}>Aramana uygun araç bulunamadı.</Text>}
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
