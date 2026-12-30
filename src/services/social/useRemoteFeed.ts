import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, apiToken, uploadPhoto } from './api';
import type { RemoteComment, RemotePost } from './api';
import { t } from '../../i18n';

/*
 * Sunucudaki akış: sayfa sayfa (20'şer) yükleme, aşağı çekip yenileme, öndeyken dakikada bir tazeleme.
 * Beğeni anında görünür (iyimser), sunucu cevabıyla düzeltilir.
 */
/** `groups`: üyesi olduğun bütün gruplar; `group:<kimlik>`: tek grup; `user:<kimlik>`: bir kişinin görebildiğin paylaşımları; `saved:<kimlik,kimlik…>`: kaydettiklerin. */
export type FeedScope = 'all' | 'friends' | 'mine' | 'groups' | `group:${string}` | `user:${string}` | `saved:${string}`;
const scopeQuery = (scope: FeedScope) => {
  const at = scope.indexOf(':');
  return at < 0 ? 'scope=' + scope : 'scope=' + scope.slice(0, at) + '&' + scope.slice(0, at) + '=' + encodeURIComponent(scope.slice(at + 1));
};
/** Yeni paylaşım bu akışta görünür mü. */
const belongs = (scope: FeedScope, post: RemotePost) => scope === 'all' || scope === 'mine' || (scope === 'groups' ? Boolean(post.group)
  : scope.startsWith('group:') ? post.group?.id === scope.slice(6) : scope.startsWith('user:') && scope.slice(5) === post.author.id && !post.group);
export type NewRemotePost = {
  title?: string; text: string; location?: string; kind?: string; tags?: string[];
  point?: { latitude: number; longitude: number }; photoUri?: string; aspect?: number;
  visibility: 'public' | 'friends'; story?: boolean;
  /** Hikâyenin anketi. */
  poll?: { question: string; options: string[] };
  /** Hikâyenin fotoğrafına yazılanlar: sunucu yalnız uygunsuz ifade için bakar, saklamaz. */
  words?: string;
  /** Bir grupta paylaşılıyorsa o grup: yalnız grubu okuyabilenler görür. */
  group?: string;
};

/** Kaydedilen paylaşımlar tek tek istenir; silinmiş ya da artık göremediğin düşer. */
async function savedPosts(ids: string[], options: { signal: AbortSignal; bearer?: string }) {
  const posts: RemotePost[] = [];
  let problem: unknown;
  for (let at = 0; at < ids.length; at += 6) {
    const part = await Promise.allSettled(ids.slice(at, at + 6).map((id) => api<{ post: RemotePost }>('/v1/posts/' + encodeURIComponent(id), options)));
    for (const item of part) if (item.status === 'fulfilled') posts.push(item.value.post); else if (!(item.reason instanceof ApiError && item.reason.status === 404)) problem = item.reason;
  }
  if (problem && !posts.length) throw problem;
  return { posts, more: false };
}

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
  // Sekme değişince o akışın son hâli hemen görünür, tazesi arkadan gelir.
  const seen = useRef(new Map<string, Pick<Snapshot, 'posts' | 'more'>>());
  const seenKey = (of: FeedQuery) => of.scope + ' ' + (of.bearer ?? '');
  const latest = useRef({ query, current });
  latest.current = { query, current };
  if (current && !current.loading) seen.current.set(seenKey(current.query), current);
  const before = query && !current ? seen.current.get(seenKey(query)) : undefined;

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
      ...(previous?.query === selected ? previous : { query: selected, posts: noPosts, more: false, ...seen.current.get(seenKey(selected)) && { posts: seen.current.get(seenKey(selected))!.posts } }),
      loading: mode, ...(mode === 'background' ? {} : { error: undefined, failedMode: undefined }),
    }));
    try {
      const options = { signal: started.controller.signal, bearer: selected.bearer };
      const result = selected.scope.startsWith('saved:') ? await savedPosts(selected.scope.slice(6).split(',').filter(Boolean), options)
        : await api<{ posts: RemotePost[]; more: boolean }>('/v1/feed?' + scopeQuery(selected.scope) + (before === undefined ? '' : '&before=' + before), options);
      if (!stillSelected()) return;
      setSnapshot((previous) => {
        if (mode !== 'more' || previous?.query !== selected) return { query: selected, posts: result.posts, more: result.more };
        const known = new Set(previous.posts.map((post) => post.id));
        const added = result.posts.filter((post) => !known.has(post.id));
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
    const photo = input.photoUri ? await uploadPhoto(input.photoUri, input.story ? 'story' : 'post') : undefined;
    if (!query || apiToken() !== query.bearer) throw new Error(t('Oturum değişti. Tekrar giriş yap.'));
    const result = await api<{ post: RemotePost }>('/v1/posts', { method: 'POST', timeoutMs: 20_000, bearer: query.bearer, body: {
      title: input.title, text: input.text, location: input.location, kind: input.kind, tags: input.tags,
      lat: input.point?.latitude, lon: input.point?.longitude, media: photo?.id, aspect: input.aspect,
      visibility: input.visibility, story: input.story, group: input.group, poll: input.poll, words: input.words || undefined,
    } });
    setOwnPosts((posts, selectedScope) => !belongs(selectedScope, result.post) ? posts : [result.post, ...posts.filter((item) => item.id !== result.post.id)]);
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
    posts: current?.posts ?? before?.posts ?? noPosts,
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
