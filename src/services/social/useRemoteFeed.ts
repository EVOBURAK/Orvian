import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, apiToken, uploadPhoto } from './api';
import type { RemoteComment, RemotePost } from './api';
import { t } from '../../i18n';

/*
 * Sunucudaki akış: sayfa sayfa (20'şer) yükleme, aşağı çekip yenileme, öndeyken dakikada bir tazeleme.
 * Beğeni anında görünür (iyimser), sunucu cevabıyla düzeltilir.
 */
export type FeedScope = 'all' | 'friends' | 'mine';
export type NewRemotePost = {
  title?: string; text: string; location?: string; kind?: string; tags?: string[];
  point?: { latitude: number; longitude: number }; photoUri?: string; aspect?: number;
  visibility: 'public' | 'friends'; story?: boolean;
};

type LoadMode = 'reset' | 'refresh' | 'more' | 'background';
type FeedQuery = { scope: FeedScope; bearer: string | undefined };
type Snapshot = {
  query: FeedQuery;
  posts: RemotePost[];
  more: boolean;
  error?: string;
  failedMode?: LoadMode;
  loading?: LoadMode;
};
const noPosts: RemotePost[] = [];
const feedPageSize = 20;

export function useRemoteFeed(scope: FeedScope, enabled: boolean, active: boolean) {
  const bearer = enabled ? apiToken() : undefined;
  const query = useMemo<FeedQuery | undefined>(() => enabled ? { scope, bearer } : undefined, [enabled, scope, bearer]);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const current = snapshot?.query === query ? snapshot : undefined;
  const request = useRef<{ query: FeedQuery; mode: LoadMode; controller: AbortController } | undefined>(undefined);
  const latest = useRef({ query, current });
  latest.current = { query, current };

  const load = useCallback(async (mode: LoadMode) => {
    const { query: selected, current: page } = latest.current;
    if (!selected) return;
    const before = mode === 'more' ? page?.posts.at(-1)?.createdAt : undefined;
    if (mode === 'more' && (!page?.more || before === undefined)) return;
    if (mode === 'background' && (page?.posts.length ?? 0) > feedPageSize) return;
    const running = request.current;
    if (running?.query === selected && (mode === 'background' || mode === 'more' || running.mode === 'reset' || running.mode === 'refresh')) return;
    running?.controller.abort();
    const started = { query: selected, mode, controller: new AbortController() };
    request.current = started;
    const stillSelected = () => request.current === started && latest.current.query === selected && apiToken() === selected.bearer;
    setSnapshot((previous) => ({
      ...(previous?.query === selected ? previous : { query: selected, posts: noPosts, more: false }),
      loading: mode, ...(mode === 'background' ? {} : { error: undefined, failedMode: undefined }),
    }));
    try {
      const result = await api<{ posts: RemotePost[]; more: boolean }>('/v1/feed?scope=' + selected.scope + (before === undefined ? '' : '&before=' + before),
        { signal: started.controller.signal, bearer: selected.bearer });
      if (!stillSelected()) return;
      setSnapshot((previous) => {
        if (mode !== 'more' || previous?.query !== selected) return { query: selected, posts: result.posts, more: result.more };
        const seen = new Set(previous.posts.map((post) => post.id));
        const added = result.posts.filter((post) => !seen.has(post.id));
        return { query: selected, posts: [...previous.posts, ...added], more: result.more };
      });
    } catch (problem) {
      if (!stillSelected()) return;
      setSnapshot((previous) => previous?.query !== selected ? previous : {
        ...previous, loading: undefined, failedMode: mode, error: problem instanceof Error ? problem.message : t('Akış yüklenemedi'),
      });
    } finally {
      if (request.current === started) request.current = undefined;
    }
  }, []);

  useEffect(() => {
    if (!query) { setSnapshot(undefined); return undefined; }
    void load('reset');
    return () => {
      if (request.current?.query !== query) return;
      request.current.controller.abort();
      request.current = undefined;
    };
  }, [load, query]);

  useEffect(() => {
    if (!query || !active) return undefined;
    const timer = setInterval(() => { void load('background'); }, 60_000);
    return () => clearInterval(timer);
  }, [active, load, query]);

  const setOwnPosts = useCallback((update: (posts: RemotePost[], scope: FeedScope) => RemotePost[]) => {
    if (!query || !latest.current.query || apiToken() !== query.bearer) return;
    setSnapshot((page) => page && page.query.bearer === query.bearer
      ? { ...page, posts: update(page.posts, page.query.scope) } : page);
  }, [query]);

  const patch = useCallback((id: string, change: Partial<RemotePost> | ((post: RemotePost) => Partial<RemotePost>)) => {
    setOwnPosts((posts) => posts.map((item) => (item.id === id ? { ...item, ...(typeof change === 'function' ? change(item) : change) } : item)));
  }, [setOwnPosts]);

  const toggleLike = useCallback(async (post: RemotePost) => {
    const liked = !post.liked;
    patch(post.id, { liked, likes: Math.max(0, post.likes + (liked ? 1 : -1)) });
    try {
      const result = await api<{ likes: number; liked: boolean }>('/v1/posts/' + post.id + '/like', { method: liked ? 'POST' : 'DELETE' });
      patch(post.id, { likes: result.likes, liked: result.liked });
    } catch {
      patch(post.id, { liked: post.liked, likes: post.likes });
    }
  }, [patch]);

  const publish = useCallback(async (input: NewRemotePost) => {
    const photo = input.photoUri ? await uploadPhoto(input.photoUri) : undefined;
    if (!query || apiToken() !== query.bearer) throw new Error(t('Oturum değişti. Tekrar giriş yap.'));
    const result = await api<{ post: RemotePost }>('/v1/posts', { method: 'POST', timeoutMs: 20_000, bearer: query.bearer, body: {
      title: input.title, text: input.text, location: input.location, kind: input.kind, tags: input.tags,
      lat: input.point?.latitude, lon: input.point?.longitude, media: photo?.id, aspect: input.aspect,
      visibility: input.visibility, story: input.story,
    } });
    setOwnPosts((posts, selectedScope) => selectedScope === 'friends' ? posts : [result.post, ...posts.filter((item) => item.id !== result.post.id)]);
    return result.post;
  }, [query, setOwnPosts]);

  const remove = useCallback(async (post: RemotePost) => {
    await api('/v1/posts/' + post.id, { method: 'DELETE' });
    setOwnPosts((posts) => posts.filter((item) => item.id !== post.id));
  }, [setOwnPosts]);

  /** Şikâyet edilen / engellenen kişinin gönderileri hemen kaybolur. */
  const hide = useCallback((predicate: (post: RemotePost) => boolean) => {
    setOwnPosts((posts) => posts.filter((item) => !predicate(item)));
  }, [setOwnPosts]);

  return {
    posts: current?.posts ?? noPosts,
    loading: Boolean(query && (!current || current.loading === 'reset' || current.loading === 'more')),
    refreshing: current?.loading === 'refresh',
    error: current?.error, failedMode: current?.failedMode, more: current?.more ?? false,
    load, toggleLike, publish, remove, hide, patch,
  };
}

export async function loadComments(postId: string, signal?: AbortSignal) {
  return (await api<{ comments: RemoteComment[] }>('/v1/posts/' + postId + '/comments', { signal })).comments;
}
export async function addComment(postId: string, text: string, parent?: string) {
  return (await api<{ comment: RemoteComment }>('/v1/posts/' + postId + '/comments', { method: 'POST', body: parent ? { text, parent } : { text } })).comment;
}
export async function pinComment(id: string, pinned: boolean) {
  return api<{ pinned: string | null }>('/v1/comments/' + id + '/pin', { method: pinned ? 'POST' : 'DELETE' });
}
export async function likeComment(id: string, liked: boolean) {
  return api<{ likes: number; liked: boolean }>('/v1/comments/' + id + '/like', { method: liked ? 'POST' : 'DELETE' });
}
export async function deleteComment(id: string) {
  await api('/v1/comments/' + id, { method: 'DELETE' });
}
