import { useEffect } from 'react';
import { useSocial } from '../../../context/SocialContext';
import { apiToken } from '../../../services/social/api';
import { openMemory } from './memory';
import { startOutbox, stopOutbox } from './outbox';

/** Mesajlaşan hesap. Taslakları ve gönderim kuyruğunu o hesaba bağlar: bekleyen mesaj, Mesajlar hiç açılmadan da gider. */
export function useChatSession() {
  const social = useSocial();
  const meId = social.me?.id;
  const bearer = social.status === 'ready' ? apiToken() : undefined;
  const guest = social.status === 'guest';
  useEffect(() => {
    if (guest) { openMemory(''); stopOutbox(); return; }
    if (!meId) return;
    openMemory(meId);
    if (bearer) startOutbox(meId, bearer);
  }, [bearer, guest, meId]);
  return { ...social, meId, bearer };
}
