import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { dual, pin } from '../../../appearance/darkColors';
import { currentLocale, t } from '../../../i18n';
import { haptics } from '../../../services/haptics';
import { cycleVoiceSpeed, decodeWave, seekVoice, toggleVoice, useVoicePlayback, useVoiceSpeed, voiceTime } from '../../../services/social/voice';
import type { VoiceTrack } from '../../../services/social/voice';
import { Pressable } from '../../Pressable';
import { chat } from './ChatParts';

const Bars = memo(function Bars({ wave, color }: { wave: string; color: string }) {
  const bars = useMemo(() => decodeWave(wave), [wave]);
  return <View pointerEvents="none" style={styles.bars}>
    {bars.map((level, index) => <View key={index} style={[styles.bar, { height: 3 + level * 23, backgroundColor: color }]} />)}
  </View>;
});

/** Mor balonun üstünde beyaz, karanlık temada da beyaz kalır; açık balonda dalga karanlıkta açılır. */
const white = pin('#FFFFFF');
const heard = dual('#5939BD', '#B79CFF');
const WAVE_WIDTH = 40 * 2.5 + 39 * 1.6;

/** Sesli mesaj: oynat düğmesi, dokunulan yerden çalan dalga, süre ve hız. `light`: mor baloncuk üstünde. */
export function VoiceMessage({ track, wave, light, onMenu }: { track: VoiceTrack; wave: string; light?: boolean; /** Basılı tutunca mesajın seçenekleri. */ onMenu?: () => void }) {
  const playback = useVoicePlayback(track.id);
  const speed = useVoiceSpeed();
  const playing = playback?.state === 'playing';
  const seconds = playback?.seconds ?? 0;
  const progress = Math.min(1, seconds * 1_000 / track.ms);
  const color = light ? white : chat.accent;
  const time = voiceTime(playback && playback.state !== 'failed' && seconds > 0 ? seconds * 1_000 : track.ms);
  return <View style={styles.row}>
    <Pressable accessibilityRole="button" accessibilityLabel={playing ? t('Duraklat') : t('Sesli mesajı dinle')} accessibilityValue={{ text: voiceTime(track.ms) }} hitSlop={8}
      onLongPress={onMenu} delayLongPress={280} onPress={() => { haptics.selection(); void toggleVoice(track); }} style={({ pressed }) => [styles.play, { backgroundColor: color }, pressed && styles.pressed]}>
      {playback?.state === 'loading' ? <ActivityIndicator size="small" color={light ? pin(chat.accent) : '#FFFFFF'} />
        : <Ionicons name={playback?.state === 'failed' ? 'refresh' : playing ? 'pause' : 'play'} size={19} color={light ? pin(chat.accent) : '#FFFFFF'} style={!playback || playback.state === 'paused' ? styles.playNudge : undefined} />}
    </Pressable>
    <View>
      <Pressable accessible={false} hitSlop={{ top: 6, bottom: 2 }} onLongPress={onMenu} delayLongPress={280} onPress={(event) => seekVoice(track, event.nativeEvent.locationX / WAVE_WIDTH)} style={styles.wave}>
        <Bars wave={wave} color={light ? pin('#FFFFFF66') : '#C9BBEC'} />
        {progress > 0 ? <View pointerEvents="none" style={[styles.heard, { width: progress * WAVE_WIDTH }]}><Bars wave={wave} color={light ? white : heard} /></View> : null}
      </Pressable>
      <View style={styles.meta}>
        <Text style={[styles.time, light && styles.timeLight]}>{playback?.state === 'failed' ? t('Ses açılamadı') : time}</Text>
        {playback && playback.state !== 'failed' ? <Pressable accessibilityRole="button" accessibilityLabel={t('Dinleme hızı')} accessibilityValue={{ text: speed + '×' }} hitSlop={10}
          onPress={() => { haptics.selection(); cycleVoiceSpeed(); }} style={[styles.speed, { backgroundColor: light ? '#FFFFFF33' : '#EFE8FC' }]}>
          <Text style={[styles.speedText, { color }]}>{speed.toLocaleString(currentLocale())}×</Text>
        </Pressable> : null}
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  playNudge: { marginStart: 2 },
  pressed: { opacity: 0.7 },
  wave: { width: WAVE_WIDTH, height: 28, justifyContent: 'center', direction: 'ltr' },
  bars: { width: WAVE_WIDTH, height: 28, flexDirection: 'row', alignItems: 'center', gap: 1.6 },
  bar: { width: 2.5, borderRadius: 1.25 },
  heard: { position: 'absolute', start: 0, top: 0, height: 28, overflow: 'hidden' },
  meta: { minHeight: 20, flexDirection: 'row', alignItems: 'center', gap: 8 },
  time: { color: chat.muted, fontSize: 12, lineHeight: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  timeLight: { color: '#FFFFFFD9' },
  speed: { minWidth: 34, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 9, alignItems: 'center' },
  speedText: { fontSize: 11, lineHeight: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
