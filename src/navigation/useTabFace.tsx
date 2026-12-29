import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, PixelRatio, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { pin } from '../appearance/darkColors';
import { profileInitials, useProfileFace } from '../context/DiscoveryContext';

const SIZE = 28;
type Shots = { idle: ImageSourcePropType; active: ImageSourcePropType };

/**
 * Sistemin sekme çubuğu (iOS 26) yalnız resim dosyası alır: portre ekranın dışında yuvarlak çizilir, görsele çevrilir.
 * Seçiliyken çevresinde halka olur. Ad da fotoğraf da yoksa `shots` boş kalır, çubuk kişi simgesini gösterir.
 */
export function useTabFace(ring: string) {
  const face = useProfileFace();
  const idle = useRef<ComponentRef<typeof View>>(null);
  const active = useRef<ComponentRef<typeof View>>(null);
  const [shots, setShots] = useState<Shots>();
  const [failed, setFailed] = useState<string>();
  const uri = face.uri && face.uri !== failed ? face.uri : undefined;
  const key = [uri, uri ? '' : face.name, face.accent, ring].join('|');
  const wanted = Boolean(uri || face.name);
  const latest = useRef(key);
  latest.current = key;

  const shoot = useCallback(async () => {
    const mine = latest.current;
    const take = async (view: ComponentRef<typeof View> | null): Promise<ImageSourcePropType> => {
      if (!view) throw new Error('portre yok');
      const file = await captureRef(view, { format: 'png', result: 'tmpfile' });
      return { uri: file.startsWith('file:') ? file : 'file://' + file, width: SIZE, height: SIZE, scale: PixelRatio.get() };
    };
    try {
      const next = { idle: await take(idle.current), active: await take(active.current) };
      if (latest.current === mine) setShots(next);
    } catch { /* Görsel alınamadı: çubuk simgeyle sürer. */ }
  }, []);
  // Fotoğraf varsa yüklenince (onLoadEnd), yoksa yazı çizilince çekilir.
  useEffect(() => {
    if (!wanted) { setShots(undefined); return; }
    if (uri) return;
    const timer = setTimeout(() => { void shoot(); }, 400);
    return () => clearTimeout(timer);
  }, [key, uri, wanted, shoot]);

  const draw = (selected: boolean) => <View ref={selected ? active : idle} collapsable={false} style={styles.box}>
    <View style={[styles.face, { backgroundColor: pin(face.accent) }, selected && { width: SIZE - 5, height: SIZE - 5 }]}>
      {uri ? <Image source={{ uri }} style={styles.photo} fadeDuration={0} onError={() => setFailed(uri)}
        onLoadEnd={selected ? () => { setTimeout(() => { void shoot(); }, 120); } : undefined} accessible={false} />
        : <Text allowFontScaling={false} style={styles.initials}>{profileInitials(face.name)}</Text>}
    </View>
    {selected ? <View style={[styles.ring, { borderColor: pin(ring) }]} /> : null}
  </View>;
  const stage = wanted ? <View key={key} pointerEvents="none" accessible={false} accessibilityElementsHidden style={styles.stage}>{draw(false)}{draw(true)}</View> : null;
  return { shots: wanted ? shots : undefined, stage };
}

const styles = StyleSheet.create({
  stage: { position: 'absolute', left: -400, top: 60, flexDirection: 'row', gap: 8 },
  box: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  face: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  initials: { color: pin('#FFFFFF'), fontSize: 11, fontWeight: '800' },
  ring: { ...StyleSheet.absoluteFill, borderRadius: SIZE / 2, borderWidth: 1.5 },
});
