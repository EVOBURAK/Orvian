import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import type { GeoPoint } from '../geocoding';
import type { AccountMark } from './accounts';
import { api } from './api';

/* Gruplar ve buluşmalar (server/api/groups.js). */
export type GroupRole = 'owner' | 'admin' | 'member' | 'pending';
export type Group = {
  id: string; name: string; topic: string; about: string; city: string | null; cover: string | null;
  /** Orvian'ın hazır grubu: adı ve açıklaması çevrilir, kurucusu yoktur. */
  official: boolean; open: boolean; members: number; role: GroupRole | null; nextEvent: number | null;
};
export type GroupPerson = { id: string; name: string; handle: string; avatar: string | null; plus?: boolean; biz?: string; mark?: AccountMark; role?: GroupRole };
export type GroupEvent = {
  id: string; title: string; text: string; place: string | null; at: number; point: GeoPoint | null;
  author: GroupPerson; going: number; joined: boolean; people: GroupPerson[];
};
export type GroupDetail = { group: Group; people: GroupPerson[]; events: GroupEvent[]; waiting?: GroupPerson[] };

export const isMember = (group: Pick<Group, 'role'>) => group.role === 'owner' || group.role === 'admin' || group.role === 'member';
export const isManager = (group: Pick<Group, 'role'>) => group.role === 'owner' || group.role === 'admin';
export const isOfficial = (id: string) => id.startsWith('orv');
export const groupName = ({ id, name }: { id: string; name: string }) => isOfficial(id) ? t(name) : name;
export const groupAbout = ({ id, about }: Pick<Group, 'id' | 'about'>) => isOfficial(id) ? t(about) : about;

const path = (id: string, rest = '') => '/v1/groups/' + encodeURIComponent(id) + rest;
type Lists = { mine: Group[]; groups: Group[] };
// Üyelikler ekranlar arasında ortak: katılınca Akış'taki paylaşım seçeneği de güncellenir.
let lists: Lists | undefined;
const listeners = new Set<(value: Lists | undefined) => void>();
function publish(value: Lists | undefined) { lists = value; for (const listener of listeners) listener(value); }
/** Bir grubun yeni hâlini (katıldı, ayrıldı, düzenlendi, silindi) listelere işler. */
export function applyGroup(id: string, next: Group | null) {
  if (!lists) return;
  const all = [...lists.mine, ...lists.groups];
  const known = all.some((group) => group.id === id);
  const updated = next ? known ? all.map((group) => group.id === id ? next : group) : [next, ...all] : all.filter((group) => group.id !== id);
  publish({ mine: updated.filter((group) => group.role), groups: updated.filter((group) => !group.role) });
}

export function useGroups(member: string | undefined) {
  const [value, setValue] = useState(lists);
  const [failed, setFailed] = useState(false);
  useEffect(() => { listeners.add(setValue); return () => { listeners.delete(setValue); }; }, []);
  const load = useCallback(async () => {
    setFailed(false);
    try { publish(await api<Lists>('/v1/groups')); } catch { setFailed(true); }
  }, []);
  const owner = useRef(member);
  useEffect(() => {
    if (owner.current !== member) { owner.current = member; publish(undefined); }
    if (member) void load();
  }, [load, member]);
  return { mine: value?.mine, groups: value?.groups, failed, load };
}
export const searchGroups = (query: string, signal: AbortSignal) => api<Lists>('/v1/groups?q=' + encodeURIComponent(query), { signal });

export async function setMembership(id: string, join: boolean) {
  const { group } = await api<{ group: Group | null }>(path(id, '/join'), { method: join ? 'POST' : 'DELETE' });
  applyGroup(id, group);
  return group;
}
export async function createGroup(input: { name: string; topic: string; about?: string; city?: string; open: boolean; cover?: string }) {
  const { group } = await api<{ group: Group }>('/v1/groups', { method: 'POST', body: input });
  applyGroup(group.id, group);
  return group;
}
export async function deleteGroup(id: string) {
  await api(path(id), { method: 'DELETE' });
  applyGroup(id, null);
}
export const loadGroup = (id: string, signal?: AbortSignal) => api<GroupDetail>(path(id), { signal });
export const manageMember = (id: string, user: string, action: 'accept' | 'remove' | 'admin' | 'member') => api(path(id, '/members'), { method: 'POST', body: { user, action } });
export const removeGroupPost = (id: string, post: string) => api(path(id, '/posts/' + encodeURIComponent(post)), { method: 'DELETE' });
export const createEvent = async (id: string, input: { title: string; text?: string; place?: string; lat?: number; lon?: number; at: number }) =>
  (await api<{ events: GroupEvent[] }>(path(id, '/events'), { method: 'POST', body: input })).events;
export const setGoing = async (event: string, going: boolean) =>
  (await api<{ events: GroupEvent[] }>('/v1/group-events/' + encodeURIComponent(event) + '/going', { method: going ? 'POST' : 'DELETE' })).events;
export const deleteEvent = async (event: string) => (await api<{ events: GroupEvent[] }>('/v1/group-events/' + encodeURIComponent(event), { method: 'DELETE' })).events;
