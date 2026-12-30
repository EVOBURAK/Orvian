import { LinearGradient } from 'expo-linear-gradient';
import { useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { PROVINCE_MAP_RATIO, provinceArt, turkeyMap } from '../../data/provinceMap';
import { routePhotos } from '../../data/routePhotos';
import { useDiscovery } from '../../context/DiscoveryContext';
import type { IconName } from '../../icons';
import { t } from '../../i18n';
import { dual, pin } from '../../appearance/darkColors';
import { haptics } from '../../services/haptics';
import { canPinWidget, pinWidget, widgetSnapshot } from '../../services/homeWidget';
import type { WidgetKind } from '../../services/homeWidget';
import { Pressable } from '../Pressable';
import { useMyVisits } from '../social/VisitSync';

const white = pin('#FFFFFF');
const blue = '#2F6BFF';
const tileColors: Record<string, readonly [IconName, string]> = {
  search: ['search', pin('#2F6BFF')], route: ['navigate-circle', pin('#0D9E78')], ask: ['sparkles', pin('#EE7623')], nearby: ['navigate', pin('#DB4066')],
};
const steps = ['Ana ekranda boş bir yere basılı tut.', 'Sol üstteki Düzenle’ye, sonra Widget Ekle’ye dokun.', 'Orvian’ı ara, beğendiğini seç ve ekle.'];

/** Ayarlar › Ana ekran widget'ı: üç widget, senin gezin ve illerinle canlı önizleme. */
export function WidgetGallery() {
  const { trips } = useDiscovery();
  const collect = useMyVisits();
  const snapshot = useMemo(() => widgetSnapshot({ trips, plates: collect().plates }), [collect, trips]);
  const day = snapshot.days[0];
  const main = day.trip ? { kicker: day.trip.when, title: day.trip.title, detail: day.trip.detail, cover: day.trip.cover }
    : { kicker: snapshot.placeLabel, title: day.title, detail: day.region, cover: day.cover };
  const photo = main.cover ? routePhotos[main.cover]?.[0]?.source : undefined;

  function card(kind: WidgetKind, title: string, detail: string, preview: React.ReactNode) {
    return <View style={styles.item}>
      {preview}
      <View style={styles.copy}>
        <Text style={styles.title}>{t(title)}</Text>
        <Text style={styles.detail}>{t(detail)}</Text>
      </View>
      {canPinWidget ? <Pressable accessibilityRole="button" accessibilityLabel={t(title) + ', ' + t('Ana ekrana ekle')} style={({ pressed }) => [styles.add, pressed && styles.pressed]}
        onPress={() => { haptics.selection(); void pinWidget(kind); }}>
        <Ionicons name="add" size={19} color={white} accessible={false} />
        <Text style={styles.addText}>{t('Ana ekrana ekle')}</Text>
      </Pressable> : null}
    </View>;
  }

  return <View style={styles.list}>
    {canPinWidget ? null : <View style={styles.item}>
      {steps.map((step, index) => <View key={step} style={styles.step}>
        <View style={styles.number}><Text style={styles.numberText}>{index + 1}</Text></View>
        <Text style={styles.stepText}>{t(step)}</Text>
      </View>)}
    </View>}

    {card('explore', 'Gezi ve günün yeri', 'Yaklaşan gezin geri sayımıyla, gezin yoksa her gün yeni bir yer.', <View style={[styles.preview, styles.cover]}>
      <LinearGradient colors={[pin('#2F6BFF'), pin('#0D1B36')]} style={StyleSheet.absoluteFill} />
      {photo ? <Image source={photo} style={[StyleSheet.absoluteFill, styles.fill]} resizeMode="cover" accessible={false} /> : null}
      <LinearGradient colors={[pin('rgba(0,0,0,0.08)'), pin('rgba(0,0,0,0.72)')]} style={StyleSheet.absoluteFill} />
      <View style={styles.chip}><Text numberOfLines={1} style={styles.chipText}>{main.kicker}</Text></View>
      <View>
        <Text numberOfLines={2} style={styles.coverTitle}>{main.title}</Text>
        <Text numberOfLines={1} style={styles.coverDetail}>{main.detail}</Text>
      </View>
    </View>)}

    {card('provinces', 'Gezdiğin iller', '81 ilden gezdiklerin haritada boyanır.', <View style={[styles.preview, styles.plain]}>
      <View style={styles.row}>
        <Text numberOfLines={1} style={styles.mapTitle}>{snapshot.progress.title}</Text>
        <Text numberOfLines={1} style={styles.mapCount}>{snapshot.progress.label}</Text>
      </View>
      <View style={styles.map}>
        <Image source={turkeyMap} style={[StyleSheet.absoluteFill, styles.fill]} resizeMode="stretch" tintColor={dual('#DCE4F0', '#2B3D60')} accessible={false} />
        {snapshot.progress.plates.map((plate) => { const art = provinceArt[plate]; return art ? <Image key={plate} source={art.source} resizeMode="stretch" tintColor={dual(blue, '#609EFF')} accessible={false}
          style={{ position: 'absolute', left: `${art.box[0] * 100}%`, top: `${art.box[1] * 100}%`, width: `${art.box[2] * 100}%`, height: `${art.box[3] * 100}%` }} /> : null; })}
      </View>
    </View>)}

    {card('shortcuts', 'Kısayollar', 'Tek dokunuşla ara, rota çiz, Orvian’a sor.', <View style={[styles.preview, styles.plain, styles.tiles]}>
      {snapshot.shortcuts.map((item) => <View key={item.icon} style={styles.tile}>
        <View style={[styles.tileIcon, { backgroundColor: tileColors[item.icon][1] }]}><Ionicons name={tileColors[item.icon][0]} size={23} color={white} accessible={false} /></View>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.tileText}>{item.title}</Text>
      </View>)}
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  item: { borderRadius: 24, backgroundColor: '#FFFFFF', padding: 14, gap: 12 },
  copy: { gap: 3, paddingHorizontal: 2 },
  title: { fontSize: 17, fontWeight: '700', color: dual('#10203F', '#F3F6FC') },
  detail: { fontSize: 14, lineHeight: 20, color: dual('#5A6780', '#A9B6D0') },
  add: { minHeight: 46, borderRadius: 23, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: pin(blue) },
  addText: { fontSize: 15.5, fontWeight: '700', color: white },
  pressed: { opacity: 0.78 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: pin(blue) },
  numberText: { fontSize: 14, fontWeight: '800', color: white },
  stepText: { flex: 1, fontSize: 15, lineHeight: 21, color: dual('#10203F', '#F3F6FC') },
  preview: { height: 156, borderRadius: 22, overflow: 'hidden' },
  cover: { padding: 14, justifyContent: 'space-between' },
  fill: { width: 'auto', height: 'auto' },
  chip: { alignSelf: 'flex-start', maxWidth: '90%', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: pin('rgba(0,0,0,0.42)') },
  chipText: { fontSize: 12, fontWeight: '700', color: white },
  coverTitle: { fontSize: 22, fontWeight: '800', color: white },
  coverDetail: { fontSize: 13, fontWeight: '600', color: pin('rgba(255,255,255,0.92)') },
  plain: { padding: 14, backgroundColor: dual('#F4F7FC', '#0D1B36') },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mapTitle: { flex: 1, fontSize: 13, fontWeight: '700', color: dual('#5A6780', '#A9B6D0') },
  mapCount: { fontSize: 16, fontWeight: '800', color: dual('#10203F', '#F3F6FC') },
  map: { flex: 1, aspectRatio: PROVINCE_MAP_RATIO, alignSelf: 'center', marginTop: 6 },
  tiles: { height: 110, flexDirection: 'row', alignItems: 'center' },
  tile: { flex: 1, alignItems: 'center', gap: 7, paddingHorizontal: 3 },
  tileIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tileText: { fontSize: 11.5, fontWeight: '700', color: dual('#10203F', '#F3F6FC') },
});
