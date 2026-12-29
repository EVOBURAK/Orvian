import { Image, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { haptics } from '../services/haptics';
import { colors } from '../theme';
import { ButtonMaterial } from './Glass';
import { Choice, ui } from './ScreenKit';
import { SpringPressable } from './motion';

import { tx } from '../i18n';
export function DiscoveryCategoryChoice({ label, artwork, selected, onPress }: {
  label: string; artwork?: ImageSourcePropType; selected: boolean; onPress: () => void;
}) {
  if (!artwork) return <Choice label={label} selected={selected} onPress={onPress} />;
  return (
    <SpringPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }}
      scaleTo={0.94} onPress={() => { haptics.selection(); onPress(); }} style={ui.choice}>
      <ButtonMaterial radius={19} tone={selected ? 'primary' : 'quiet'} />
      <View style={styles.frame}><Image source={artwork} style={styles.image} resizeMode="contain" accessible={false} /></View>
      <Text style={[ui.choiceLabel, selected && ui.choiceLabelSelected]}>{tx(label)}</Text>
    </SpringPressable>
  );
}

const styles = StyleSheet.create({
  frame: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  image: { width: 25, height: 25 },
});
