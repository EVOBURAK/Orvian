import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { t, tn, tx } from '../../i18n';
import { haptics } from '../../services/haptics';
import type { RemotePost } from '../../services/social/api';
import { Pressable } from '../Pressable';

const GAP = 4;
/** Üç sütunlu paylaşım ızgarası. Genişliğini kendi ölçer: yüzdeyle verilen kare Android'de sıfır yüksekliğe çöküyordu. */
export const PostGrid = memo(function PostGrid({ posts, onOpen }: { posts: readonly RemotePost[]; onOpen: (post: RemotePost) => void }) {
  const [width, setWidth] = useState(0);
  const size = Math.floor((width - GAP * 2) / 3);
  return <View style={styles.grid} onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}>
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
  pressed: { opacity: 0.75 },
  text: { flex: 1, color: '#FFFFFF', fontSize: 14, lineHeight: 18, fontWeight: '700', padding: 11 },
  shade: { position: 'absolute', start: 0, end: 0, bottom: 0, height: 44 },
  meta: { position: 'absolute', start: 8, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', marginEnd: 4 },
  friends: { position: 'absolute', end: 6, top: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: '#160C2E99', alignItems: 'center', justifyContent: 'center' },
});
