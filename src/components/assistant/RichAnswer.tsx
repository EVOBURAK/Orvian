import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable as Tap, StyleSheet, Text, View } from 'react-native';
import { dual } from '../../appearance/darkColors';
import { useReduceMotion } from '../motion';
import { nextStop, parseLine, richLines, type Span } from './richText';
import { tone } from './tone';

const Spans = ({ spans }: { spans: Span[] }) => spans.map((span, index) => span.bold || span.italic
  ? <Text key={index} style={[span.bold && styles.bold, span.italic && styles.italic]}>{span.text}</Text> : span.text);

/** Bir satır; yanıt yazılırken yalnız son satır yeniden çizilir. */
const RichLine = memo(function RichLine({ source, selectable }: { source: string; selectable: boolean }) {
  const { kind, mark, spans } = parseLine(source);
  if (kind === 'gap') return <View style={styles.gap} />;
  if (kind === 'heading') return <Text accessibilityRole="header" selectable={selectable} style={styles.heading}><Spans spans={spans} /></Text>;
  if (kind === 'text') return <Text selectable={selectable} style={styles.text}><Spans spans={spans} /></Text>;
  return <View style={styles.item}>
    {kind === 'bullet' ? <View style={styles.dot} /> : <Text style={styles.mark}>{mark}</Text>}
    <Text selectable={selectable} style={[styles.text, styles.itemText]}><Spans spans={spans} /></Text>
  </View>;
});

export const RichText = memo(function RichText({ text, selectable = true }: { text: string; selectable?: boolean }) {
  const lines = useMemo(() => richLines(text), [text]);
  return <View style={styles.box}>{lines.map((line, index) => <RichLine key={index} source={line} selectable={selectable} />)}</View>;
});

const TICK_MS = 34;
/**
 * Yanıt sözcük sözcük yazılır. Sunucudan gelen metin öne geçerse hızlanır, tek parça gelen yanıt ~2 saniyede biter;
 * dokununca hepsi görünür. "Hareketi azalt" açıkken biten satırlar olduğu gibi çizilir. `writing`: metin hâlâ geliyor.
 */
export function FlowingAnswer({ text, writing, onDone }: { text: string; writing: boolean; onDone?: () => void }) {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(0);
  const state = useRef({ text, writing, shown: 0 });
  state.current.text = text;
  state.current.writing = writing;
  const done = !writing && shown >= text.length;
  useEffect(() => {
    if (reduce) return undefined;
    const timer = setInterval(() => {
      const now = state.current;
      if (now.shown >= now.text.length) { if (!now.writing) clearInterval(timer); return; }
      const left = now.text.length - now.shown;
      now.shown = nextStop(now.text, now.shown, now.writing ? Math.ceil(left / 22) : Math.max(3, Math.ceil(left / 26)));
      setShown(now.shown);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [reduce, writing]);
  const finish = useRef(onDone);
  finish.current = onDone;
  const over = reduce ? !writing : done;
  useEffect(() => { if (over) finish.current?.(); }, [over]);
  const visible = reduce ? writing ? text.slice(0, text.lastIndexOf('\n') + 1) : text : text.slice(0, shown);
  const skip = () => { state.current.shown = state.current.text.length; setShown(state.current.shown); };
  return <Tap accessible={false} onPress={over ? undefined : skip} disabled={over}><RichText text={visible} selectable={over} /></Tap>;
}

const styles = StyleSheet.create({
  box: { gap: 5 },
  gap: { height: 3 },
  heading: { color: tone.ink, fontSize: 17, lineHeight: 23, fontWeight: '800', letterSpacing: -0.2, marginTop: 4 },
  text: { color: tone.ink, fontSize: 16, lineHeight: 24 },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  item: { flexDirection: 'row', gap: 9, paddingStart: 2 },
  itemText: { flex: 1 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 9, backgroundColor: dual('#522AA2', '#BFA5FF') },
  mark: { minWidth: 20, color: tone.accent, fontSize: 15, lineHeight: 24, fontWeight: '800' },
});
