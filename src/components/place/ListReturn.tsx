import { Ionicons } from '@react-native-vector-icons/ionicons';
import { forwardRef, useImperativeHandle, useState } from 'react';
import { StyleSheet, View, type NativeScrollEvent } from 'react-native';
import { t } from '../../i18n';
import { Pressable } from '../Pressable';
import { journal } from '../TravelCanvas';
import { Rise } from '../motion';

export type ListReturnHandle = { scroll: (event: NativeScrollEvent) => void };

/** The two clipped halves draw an arc without a map, SVG or a frame loop. */
function Arc({degrees, right}: {degrees: number; right?: boolean}) {
  return <View style={[styles.half, right ? {right: 0} : {left: 0}]}>
    <View style={[styles.ring, styles.arc, right ? {left: -20} : {left: 0},
      {transform: [{rotate: degrees + 'deg'}]}]}>
      <View style={[styles.colorHalf, right ? {left: 0} : {right: 0}]}>
        <View style={[styles.ring, {borderColor: journal.accent}, right ? {left: 0} : {right: 0}]}/>
      </View>
    </View>
  </View>;
}

export const ListReturn = forwardRef<ListReturnHandle, {onPress: () => void}>(function ListReturn({onPress}, ref) {
  const [percent, setPercent] = useState(0);
  useImperativeHandle(ref, () => ({
    scroll({contentOffset, contentSize, layoutMeasurement}) {
      const range = contentSize.height - layoutMeasurement.height;
      const pos = contentOffset.y;
      setPercent(range <= 0 || pos < Math.min(320, layoutMeasurement.height * .75)
        ? 0 : Math.max(1, Math.min(100, Math.round(100 * pos / range))));
    },
  }), []);
  return <View style={styles.slot}>
    {percent > 0 && <Rise>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Başa dön')}
        accessibilityValue={{text: percent + '%'}} onPress={onPress} style={styles.slot}>
        <View style={styles.track} pointerEvents="none">
          <View style={styles.ring}/>
          <Arc degrees={Math.min(180, percent * 3.6)} right />
          <Arc degrees={Math.max(0, percent * 3.6 - 180)}/>
          <Ionicons name="arrow-up" color={journal.accent} size={21}/>
        </View>
      </Pressable>
    </Rise>}
  </View>;
});

const styles = StyleSheet.create({
  slot: {height: 44, width: 44, alignItems: 'center', justifyContent: 'center'},
  ring: {position: 'absolute', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2.5, borderColor: '#DCD5F4', backgroundColor: '#FEFDFF'},
  track: {width: 40, height: 40, alignItems: 'center', justifyContent: 'center'},
  half: {position: 'absolute', top: 0, width: 20, height: 40, overflow: 'hidden'},
  arc: {position: 'absolute', borderWidth: 0, backgroundColor: 'transparent'},
  colorHalf: {position: 'absolute', top: 0, width: 20, height: 40, overflow: 'hidden'},
});
