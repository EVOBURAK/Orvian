import { TravelMaterial } from '../TravelUI';
import { useFocusEffect } from '@react-navigation/native';
import { memo, useCallback, useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import { t } from '../../i18n';
import { useAppForeground } from '../../services/appForeground';
import { haptics } from '../../services/haptics';
import { listFriendConversations } from '../../services/social/messages';
import { MotionGlyph } from '../OrvianMotion';
import { Pressable } from '../Pressable';
import { useKeepMounted } from '../useKeepMounted';
import { rememberInbox } from './chat/memory';
import { useChatSession } from './chat/session';

// Sekmeler arasında yalnız sayı durur; her sekme dokunuşunda yeniden sorulmaz.
let last: { owner: string; count: number; time: number } | undefined;
export const InboxAction = memo(function InboxAction({ onOpen, showing, size = 44 }: { onOpen?: () => void; showing?: boolean; size?: number }) {
  const { status, meId: owner, bearer, enabled } = useChatSession();
  const foreground = useAppForeground();
  const [open, setOpen] = useState(false);
  const [summary, update] = useState(last);
  const visible = showing ?? open;
  const unread = status === 'ready' && summary?.owner === owner ? summary?.count ?? 0 : 0;
  const Inbox = useKeepMounted(open) ? (require('./FriendChatSheet') as typeof import('./FriendChatSheet')).FriendInboxSheet : null;

  useFocusEffect(useCallback(() => {
    if (visible) { last = undefined; return; }
    if (!foreground || !owner || !bearer) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = () => {
      void listFriendConversations({ bearer, signal: controller.signal }).then((inbox) => {
        if (controller.signal.aborted) return;
        rememberInbox(inbox);
        const now = Date.now();
        // Sessize alınan sohbet simgede sayılmaz.
        last = { owner, count: inbox.conversations.reduce((n, row) => n + ((row.mutedUntil ?? 0) > now ? 0 : row.unread ?? 0), 0), time: now };
        update(last);
      }).catch(() => undefined).finally(() => {
        if (!controller.signal.aborted) timer = setTimeout(poll, 30_000);
      });
    };
    const cached = last?.owner === owner ? last : undefined;
    update(cached);
    timer = setTimeout(poll, Math.max(400, (cached?.time ?? 0) + 30_000 - Date.now()));
    return () => { controller.abort(); clearTimeout(timer); };
  }, [bearer, foreground, owner, visible]));

  if (!enabled || status === 'guest') return null;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Mesajlar') + (unread ? ', ' + t('{n} okunmamış', { n: unread }) : '')}
      onPress={() => { Keyboard.dismiss(); haptics.selection(); if (onOpen) onOpen(); else setOpen(true); }}
      style={[styles.button, { width: size, height: size, borderRadius: size / 2 }]}>
      <TravelMaterial radius={size / 2} floating />
      <MotionGlyph name="MessageCircle" trigger={unread + 1} size={23} color="#281D43" />
      {unread > 0 && <View style={styles.badge}><Text style={styles.count}>{unread > 9 ? '9+' : unread}</Text></View>}
    </Pressable>
    {Inbox && <Inbox visible={open} onClose={() => setOpen(false)} />}
  </>;
});
const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -3, end: -3, minWidth: 19, height: 19, paddingHorizontal: 4, borderRadius: 10,
    backgroundColor: '#BA2355', alignItems: 'center', justifyContent: 'center' },
  count: { fontWeight: '800', color: 'white', fontSize: 11 },
});
