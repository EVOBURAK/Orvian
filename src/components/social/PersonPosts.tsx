import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../../i18n';
import { haptics } from '../../services/haptics';
import type { RemotePost } from '../../services/social/api';
import type { useRemoteFeed } from '../../services/social/useRemoteFeed';
import { PhotoViewer } from '../feed/FeedSheets';
import { remoteToPost, sharePost } from '../feed/postTools';
import { RemoteCommentsSheet } from '../feed/RemoteComments';
import { useRemoteCard, useRemoteMenu } from '../feed/useRemotePosts';
import { Modal } from '../Modal';
import { TravelIconButton, travel } from '../TravelUI';

/** Izgarada dokunulan paylaşımdan başlayarak kişinin paylaşımları, Akış'takiyle aynı kartlarla: beğeni, yorum, kaydet, paylaş. */
export function PersonPosts({ name, start, feed, onClose }: { name: string; start: string; feed: ReturnType<typeof useRemoteFeed>; onClose: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const [now] = useState(Date.now);
  const [comments, setComments] = useState<RemotePost>();
  const [photo, setPhoto] = useState<RemotePost>();
  const rows = useMemo(() => {
    const posts = feed.posts.filter((post) => !post.story);
    return posts.slice(Math.max(0, posts.findIndex((post) => post.id === start)));
  }, [feed.posts, start]);
  const menu = useRemoteMenu(feed);
  const openMenu = useCallback((post: RemotePost) => menu(post), [menu]);
  const card = useRemoteCard({ toggleLike: feed.toggleLike, now, onComments: setComments, onMenu: openMenu, onPhoto: setPhoto });
  const detail = comments && (feed.posts.find((post) => post.id === comments.id) ?? comments);
  return <Modal visible animationType="slide" presentationStyle="overFullScreen" onRequestClose={onClose}>
    <StatusBar style="dark" />
    <View style={[styles.screen, { paddingTop: top + 6 }]}>
      <View style={styles.bar}>
        <TravelIconButton icon="chevron-back" label={t('Geri')} onPress={onClose} />
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>{name}</Text>
        <View style={styles.side} />
      </View>
      <FlatList data={rows} keyExtractor={(post) => post.id} renderItem={({ item }) => <View style={styles.row}>{card(item)}</View>}
        initialNumToRender={2} maxToRenderPerBatch={4} windowSize={7} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 10, paddingBottom: Math.max(bottom, 16) + 20 }}
        onEndReachedThreshold={0.6} onEndReached={() => { if (feed.more && !feed.loading && feed.failedMode !== 'more') void feed.load('more'); }}
        ListFooterComponent={feed.more && feed.loading ? <ActivityIndicator color={travel.pine} style={styles.loading} /> : undefined}
        ListEmptyComponent={<Text style={styles.empty}>{t('Paylaşım artık görünmüyor.')}</Text>} />
    </View>
    {detail ? <RemoteCommentsSheet key={detail.id} post={detail} onClose={() => setComments(undefined)}
      onCountChange={(delta) => feed.patch(detail.id, (post) => ({ comments: Math.max(0, post.comments + delta) }))}
      onLike={() => { haptics.light(); void feed.toggleLike(detail); }} onShare={() => { void sharePost(remoteToPost(detail), undefined, detail); }} /> : null}
    {photo?.photo ? <PhotoViewer photo={{ source: { uri: photo.photo }, label: photo.title ?? undefined }} onClose={() => setPhoto(undefined)} /> : null}
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: travel.background },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingBottom: 6 },
  title: { flex: 1, textAlign: 'center', color: travel.ink, fontSize: 19, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4 },
  side: { width: 44 },
  row: { width: '100%', maxWidth: 690, alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 16 },
  loading: { paddingVertical: 20 },
  empty: { color: travel.muted, fontSize: 16, lineHeight: 22, textAlign: 'center', padding: 40 },
});
