import { memo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { pin } from '../../appearance/darkColors';
import type { CarBody } from '../../data/carBodies';
import { bodySprites } from '../../data/vehicleSprites';

/** Üstten görünen araç: boya katmanı seçilen renge boyanır, cam, ışık ve gölge üstüne gelir (data/carBodies.ts). */
export const CarArt = memo(function CarArt({ body, color, size, style }: { body: CarBody; color: string; size: number; style?: StyleProp<ViewStyle> }) {
  const { paint, detail } = bodySprites[body];
  const box = { width: size, height: size };
  return <View pointerEvents="none" accessible={false} style={[box, style]}>
    <Image source={paint} tintColor={pin(color)} fadeDuration={0} resizeMode="contain" style={[StyleSheet.absoluteFill, box]} />
    <Image source={detail} fadeDuration={0} resizeMode="contain" style={[StyleSheet.absoluteFill, box]} />
  </View>;
});
