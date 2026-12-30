import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FeedPost, Place } from '../../data/places';
import { api, ApiError, apiToken } from './api';
import type { RemotePost, SocialUser } from './api';

/*
 * HİKÂYELER (30 Aralık 2026, sunucusu server/api/stories.js). Şerit kişi kişidir: bir halka bir kişinin bugünkü bütün hikâyeleri.
 * Sunucu hikâye uçlarını bilmiyorsa (404) şerit akıştaki hikâye gönderilerinden kurulur; görüldü, anket ve öne çıkanlar o zaman yoktur.
 */
export const storyDuration = 24 * 3_600_000;
export type StoryPoll = { question: string; options: string[]; choice: number | null; /** Oy verince ya da hikâye seninse gelir. */ counts?: number[] };
export type Story = {
  id: string; photo: string | null; aspect: number | null; title: string | null; text: string; location: string | null; kind?: string | null;
  point: { latitude: number; longitude: number } | null; visibility: 'public' | 'friends' | 'group'; createdAt: number;
  likes: number; liked: boolean; seen: boolean; views?: number; poll?: StoryPoll;
  /** Yalnız bu cihazda duran hikâye (gönderilirken ya da topluluğa bağlı değilken). */
  local?: FeedPost; place?: Place;
};
export type StoryAuthor = Pick<SocialUser, 'id' | 'name' | 'handle' | 'avatar' | 'plus' | 'biz' | 'mark'>;
export type StoryPerson = { author: StoryAuthor; friend: boolean; own: boolean; stories: Story[]; /** Öne çıkan albümün adı ve kimliği. */ album?: { id: string; title: string } };
export type StoryViewer = { person: SocialUser; at: number; liked: boolean; choice: number | null };
export type Highlight = { id: string; title: string; stories: Story[] };
export type NewPoll = { question: string; options: string[] };

const storyPath = (id: string) => '/v1/stories/' + encodeURIComponent(id);
export const storyViewers = (id: string, signal?: AbortSignal) => api<{ story: Story; viewers: StoryViewer[] }>(storyPath(id) + '/viewers', { signal });
export const voteStory = async (id: string, choice: number) => (await api<{ poll: StoryPoll }>(storyPath(id) + '/vote', { method: 'POST', body: { choice } })).poll;
export const likeStory = (id: string, liked: boolean) => api<{ likes: number; liked: boolean }>('/v1/posts/' + encodeURIComponent(id) + '/like', { method: liked ? 'POST' : 'DELETE' });
export const removeStory = (id: string) => api('/v1/posts/' + encodeURIComponent(id), { method: 'DELETE' });
export const storyArchive = async (signal?: AbortSignal) => (await api<{ stories: Story[] }>('/v1/stories/archive', { signal })).stories;
/** `user` boşsa kendi albümlerin. */
export const highlightsOf = async (user: string, signal?: AbortSignal) => (await api<{ highlights: Highlight[] }>('/v1/highlights' + (user ? '?user=' + encodeURIComponent(user) : ''), { signal })).highlights;
/** Akış'tan eklenen albüm açık duran profil sayfasında da görünsün. */
const highlightListeners = new Set<() => void>();
export const onHighlightsChange = (listener: () => void) => { highlightListeners.add(listener); return () => { highlightListeners.delete(listener); }; };
const highlightsChanged = <T>(result: T) => { highlightListeners.forEach((listener) => listener()); return result; };
export const saveHighlight = (title: string, stories: string[], id?: string) => api<{ id: string }>('/v1/highlights' + (id ? '/' + encodeURIComponent(id) : ''), { method: id ? 'PUT' : 'POST', body: { title, stories } }).then(highlightsChanged);
export const removeHighlight = (id: string) => api('/v1/highlights/' + encodeURIComponent(id), { method: 'DELETE' }).then(highlightsChanged);

/** Eski sunucu: hikâyeler akıştaki gönderilerden kişi kişi toplanır. */
export function peopleFromPosts(posts: readonly RemotePost[], me: string | undefined, now: number): StoryPerson[] {
  const people = new Map<string, StoryPerson>();
  for (const post of posts) {
    if (!post.story || !post.photo || now - post.createdAt >= storyDuration) continue;
    const own = post.author.id === me;
    const entry = people.get(post.author.id) ?? { author: post.author, friend: false, own, stories: [] };
    entry.stories.unshift({ id: post.id, photo: post.photo, aspect: post.aspect, title: post.title, text: post.text, location: post.location, kind: post.kind, point: post.point,
      visibility: post.visibility, createdAt: post.createdAt, likes: post.likes, liked: post.liked, seen: own });
    people.set(post.author.id, entry);
  }
  return [...people.values()].sort((a, b) => Number(b.own) - Number(a.own));
}

/** İlk görülmemiş hikâye; hepsi görüldüyse baştan. */
export const firstUnseen = (person: StoryPerson) => Math.max(0, person.stories.findIndex((story) => !story.seen));

/** `active`: Akış ekranda. `posts`: eski sunucuda yedek olarak kullanılan akış gönderileri. */
export function useStories(me: string | undefined, active: boolean, posts: readonly RemotePost[], now: number) {
  const [remote, setRemote] = useState<{ me: string; people: StoryPerson[] }>();
  const [supported, setSupported] = useState(true);
  const running = useRef<AbortController>(undefined);
  const seen = useRef(new Set<string>());
  const queue = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    const bearer = apiToken();
    if (!me || !bearer) return;
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    try {
      const { people } = await api<{ people: StoryPerson[] }>('/v1/stories', { signal: controller.signal, bearer });
      if (controller.signal.aborted) return;
      setSupported(true);
      // Görüldü bilgisi sunucuya henüz varmamış olabilir: bu oturumda görülen yine görülmüş sayılır.
      setRemote({ me, people: people.map((person) => ({ ...person, stories: person.stories.map((story) => seen.current.has(story.id) ? { ...story, seen: true } : story) })) });
    } catch (problem) {
      if (!controller.signal.aborted && problem instanceof ApiError && problem.status === 404) setSupported(false);
    }
  }, [me]);

  useEffect(() => {
    if (!me || !active) return undefined;
    void load();
    const every = setInterval(() => { void load(); }, 90_000);
    return () => { clearInterval(every); running.current?.abort(); };
  }, [active, load, me]);

  const patch = useCallback((id: string, change: Partial<Story>) => setRemote((current) => current && { ...current,
    people: current.people.map((person) => person.stories.some((story) => story.id === id) ? { ...person, stories: person.stories.map((story) => story.id === id ? { ...story, ...change } : story) } : person) }), []);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const ids = [...queue.current];
    queue.current.clear();
    if (ids.length && apiToken()) api('/v1/stories/seen', { method: 'POST', body: { ids } }).catch(() => ids.forEach((id) => queue.current.add(id)));
  }, []);
  /** Ekrana gelen hikâye. Sunucuya birkaç saniyede bir toplu gider. */
  const markSeen = useCallback((story: Story) => {
    if (story.local || seen.current.has(story.id)) return;
    seen.current.add(story.id);
    patch(story.id, { seen: true });
    if (!supported || story.seen) return;
    queue.current.add(story.id);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 2_500);
  }, [flush, patch, supported]);
  useEffect(() => flush, [flush]);

  const drop = useCallback((test: (story: Story, person: StoryPerson) => boolean) => setRemote((current) => current && { ...current,
    people: current.people.map((person) => ({ ...person, stories: person.stories.filter((story) => !test(story, person)) })).filter((person) => person.stories.length) }), []);

  const people = useMemo(() => {
    if (!me) return [];
    if (supported) return (remote?.me === me ? remote.people : []).map((person) => person.stories.some((story) => now - story.createdAt >= storyDuration)
      ? { ...person, stories: person.stories.filter((story) => now - story.createdAt < storyDuration) } : person).filter((person) => person.stories.length);
    return peopleFromPosts(posts, me, now).map((person) => ({ ...person, stories: person.stories.map((story) => seen.current.has(story.id) ? { ...story, seen: true } : story) }));
  }, [me, now, posts, remote, supported]);
  return { people, supported, load, patch, markSeen, flush, drop };
}
