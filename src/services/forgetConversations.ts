import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, Paths } from 'expo-file-system';

/**
 * Silinen hesabın telefondaki yazışmaları. Orvian'a sor geçmişi telefondaki hesap kimliğiyle, mesaj taslakları ile
 * gönderilmeyi bekleyenler sunucudaki kimlikle saklanır: ikisi için ayrı ayrı çağrılır.
 */
export async function forgetConversations(id: string) {
  const exact = new Set(['ai.chats.', 'chat.drafts.', 'chat.outbox.'].map((name) => 'roamly.tool.' + name + id));
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((key) => exact.has(key) || key.startsWith('roamly.tool.ai.chat.' + id + '.')));
  const folder = new Directory(Paths.document, 'orvian-chat', id.replace(/[^\w-]/g, ''));
  if (folder.exists) folder.delete();
}
