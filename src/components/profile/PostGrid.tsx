import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { t, tn, tx } from '../../i18n';
import { haptics } from '../../services/haptics';
import type { RemotePost } from '../../services/social/api';
import { JellyIcon } from '../JellyIcon';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

const GAP = 4;
/** Üç sütunlu paylaşım ızgarası. Genişliğini kendi ölçer: yüzdeyle verilen kare Android'de sıfır yüksekliğe çöküyordu. */
export const PostGrid = memo(function PostGrid({ posts, onOpen, onAdd }: { posts: readonly RemotePost[]; onOpen: (post: RemotePost) => void; /** Verilirse ilk kare "Yeni paylaşım"dır. */ onAdd?: () => void }) {
  const [width, setWidth] = useState(0);
  const size = Math.floor((width - GAP * 2) / 3);
  return <View style={styles.grid} onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}>
    {size > 0 && onAdd ? <Pressable accessibilityRole="button" accessibilityLabel={t('Yeni paylaşım')} onPress={() => { haptics.selection(); onAdd(); }}
      style={({ pressed }) => [styles.add, { width: size, height: size }, pressed && styles.pressed]}>
      <JellyIcon name="Camera" size={38} autoPlay delay={500} />
      <Text style={styles.addText} numberOfLines={2}>{t('Yeni paylaşım')}</Text>
    </Pressable> : null}
    {size > 0 ? posts.map((post) => <Pressable key={post.id} accessibilityRole="button"
      accessibilityLabel={(post.title || post.location || t('Paylaşım')) + ', ' + tn('{n} beğeni', post.likes) + ', ' + tn('{n} yorum', post.comments)}
      onPress={() => { haptics.selection(); onOpen(post); }} style={({ pressed }) => [styles.cell, { width: size, height: size }, pressed && styles.pressed]}>
      <LinearGradient pointerEvents="none" colors={['#8E6FD8', '#4B2A98']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {post.photo ? <Image source={{ uri: post.photo }} style={StyleSheet.absoluteFill} resizeMode="cover" resizeMethod="resize" accessible={false} />
        : <Text style={styles.text} numberOfLines={5}>{post.title || post.text}</Text>}
      {post.likes || post.comments ? <>
        <LinearGradient pointerEvents="none" colors={['#160C2E00', '#160C2EB3']} style={styles.shade} />
        <View style={styles.meta}>
          {post.likes ? <><Ionicons name="heart" size={12} color="#FFFFFF" /><Text style={styles.metaText}>{tx(post.likes)}</Text></> : null}
          {post.comments ? <><Ionicons name="chatbubble" size={11} color="#FFFFFF" /><Text style={styles.metaText}>{tx(post.comments)}</Text></> : null}
        </View>
      </> : null}
      {post.visibility === 'friends' ? <View style={styles.friends}><Ionicons name="people" size={12} color="#FFFFFF" /></View> : null}
    </Pressable>) : null}
  </View>;
});

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', minHeight: 60 },
  cell: { overflow: 'hidden', backgroundColor: '#8E6FD8', borderRadius: 6 },
  add: { alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 6, paddingHorizontal: 8, backgroundColor: travel.mint },
  addText: { color: travel.ink, fontSize: 13, lineHeight: 17, fontWeight: '700', textAlign: 'center' },
  pressed: { opacity: 0.75 },
  text: { flex: 1, color: '#FFFFFF', fontSize: 14, lineHeight: 18, fontWeight: '700', padding: 11 },
  shade: { position: 'absolute', start: 0, end: 0, bottom: 0, height: 44 },
  meta: { position: 'absolute', start: 8, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', marginEnd: 4 },
  friends: { position: 'absolute', end: 6, top: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: '#160C2E99', alignItems: 'center', justifyContent: 'center' },
});
