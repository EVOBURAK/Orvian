import type { RootTabParamList } from '../../navigation/types';
import type { RemoteNotification } from './notifications';

export function notificationTarget(item: RemoteNotification, request = Date.now()): RootTabParamList['Akış'] {
  if (item.type === 'friend_request' || item.type === 'friend_accepted') {
    return { openProfile: { id: item.user.id, request } };
  }
  return item.post?.id ? { openPost: { id: item.post.id, request } } : undefined;
}
