import type { ImageSourcePropType } from 'react-native';
import type { IconName } from '../icons';

/** Grup konuları (server/api/groups.js GROUP_TOPICS ile aynı sıra) · art geniş kapak, small konu simgesi, logo kapaksız grupların amblemi. */
export type GroupTopic = 'dag' | 'yuruyus' | 'kamp' | 'bisiklet' | 'motosiklet' | 'karavan' | 'foto' | 'tarih' | 'lezzet' | 'deniz' | 'kis' | 'aile' | 'diger';
export const groupTopics: Record<GroupTopic, { label: string; icon: IconName; art: ImageSourcePropType; logo: ImageSourcePropType; small: ImageSourcePropType }> = {
  dag: { label: 'Dağcılık', icon: 'flag-outline', art: require('../../assets/groups/dag.webp'), small: require('../../assets/groups/dag-k.webp'), logo: require('../../assets/groups/editorial/dag.webp') },
  yuruyus: { label: 'Yürüyüş', icon: 'walk-outline', art: require('../../assets/groups/yuruyus.webp'), small: require('../../assets/groups/yuruyus-k.webp'), logo: require('../../assets/groups/editorial/yuruyus.webp') },
  kamp: { label: 'Kamp', icon: 'bonfire-outline', art: require('../../assets/groups/kamp.webp'), small: require('../../assets/groups/kamp-k.webp'), logo: require('../../assets/groups/editorial/kamp.webp') },
  bisiklet: { label: 'Bisiklet', icon: 'bicycle-outline', art: require('../../assets/groups/bisiklet.webp'), small: require('../../assets/groups/bisiklet-k.webp'), logo: require('../../assets/groups/editorial/bisiklet.webp') },
  motosiklet: { label: 'Motosiklet', icon: 'speedometer-outline', art: require('../../assets/groups/motosiklet.webp'), small: require('../../assets/groups/motosiklet-k.webp'), logo: require('../../assets/groups/editorial/motosiklet.webp') },
  karavan: { label: 'Karavan', icon: 'bus-outline', art: require('../../assets/groups/karavan.webp'), small: require('../../assets/groups/karavan-k.webp'), logo: require('../../assets/groups/editorial/karavan.webp') },
  foto: { label: 'Fotoğraf', icon: 'camera-outline', art: require('../../assets/groups/foto.webp'), small: require('../../assets/groups/foto-k.webp'), logo: require('../../assets/groups/editorial/foto.webp') },
  tarih: { label: 'Tarih', icon: 'business-outline', art: require('../../assets/groups/tarih.webp'), small: require('../../assets/groups/tarih-k.webp'), logo: require('../../assets/groups/editorial/tarih.webp') },
  lezzet: { label: 'Lezzet', icon: 'restaurant-outline', art: require('../../assets/groups/lezzet.webp'), small: require('../../assets/groups/lezzet-k.webp'), logo: require('../../assets/groups/editorial/lezzet.webp') },
  deniz: { label: 'Deniz ve dalış', icon: 'boat-outline', art: require('../../assets/groups/deniz.webp'), small: require('../../assets/groups/deniz-k.webp'), logo: require('../../assets/groups/editorial/deniz.webp') },
  kis: { label: 'Kayak ve kar', icon: 'snow-outline', art: require('../../assets/groups/kis.webp'), small: require('../../assets/groups/kis-k.webp'), logo: require('../../assets/groups/editorial/kis.webp') },
  aile: { label: 'Aile', icon: 'people-outline', art: require('../../assets/groups/aile.webp'), small: require('../../assets/groups/aile-k.webp'), logo: require('../../assets/groups/editorial/aile.webp') },
  diger: { label: 'Başka bir konu', icon: 'compass-outline', art: require('../../assets/groups/diger.webp'), small: require('../../assets/groups/diger-k.webp'), logo: require('../../assets/groups/editorial/diger.webp') },
};
export const topicIds = Object.keys(groupTopics) as GroupTopic[];
export const topicOf = (topic: string) => groupTopics[topic as GroupTopic] ?? groupTopics.diger;
