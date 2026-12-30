import type { IconName } from '../icons';
import type { JellyName } from './jellyNames';

/** Çizgi simgelerin renkli karşılıkları; sondaki "-outline" fark etmez. Burada olmayan simge çizgi kalır (components/JellyIcon JellyGlyph). */
const pairs: Record<string, JellyName> = {
  'add-circle': 'Plus', airplane: 'Plane', alarm: 'Alarm', 'alert-circle': 'Warning', analytics: 'LineChart', apps: 'Dashboard', archive: 'Folder', bag: 'ShoppingBag',
  'battery-charging': 'Bolt', bed: 'Company', book: 'Knowledge', bookmark: 'Bookmark', briefcase: 'Briefcase', brush: 'Palette', build: 'Tools', bulb: 'Lightbulb', business: 'Company',
  cafe: 'Coffee', calendar: 'Calendar', 'calendar-number': 'Calendar', call: 'Phone', camera: 'Camera', car: 'Car', 'car-sport': 'Car', card: 'CreditCard', cash: 'Coin',
  chatbubble: 'Reply', chatbubbles: 'Thread', 'chatbubble-ellipses': 'Typing', checkbox: 'Plan', 'checkmark-circle': 'Check', 'checkmark-done': 'Check', clipboard: 'Plan',
  'close-circle': 'CircleX', cloud: 'Cloud', 'cloud-done': 'Cloud', 'cloud-download': 'Download', 'cloud-offline': 'Cloud', 'cloud-upload': 'Cloud', 'color-palette': 'Palette', compass: 'Compass',
  construct: 'Tools', contrast: 'Palette', create: 'Edit', cube: 'Globe', diamond: 'Gem', document: 'Report', 'document-text': 'Report', download: 'Download', earth: 'Globe', exit: 'LogOut', eye: 'Eye',
  film: 'VideoCall', fitness: 'HeartPulse', flag: 'Milestone', flame: 'Flame', flash: 'Bolt', flower: 'Sprout', folder: 'Folder', 'folder-open': 'Folder', footsteps: 'History', gift: 'Gift',
  'git-compare': 'Swap', 'git-network': 'Pin', globe: 'Globe', grid: 'Dashboard', headset: 'Headphones', heart: 'Like', 'help-buoy': 'Lightbulb', 'help-circle': 'Help', home: 'Home', hourglass: 'Timer',
  image: 'Image', images: 'Image', 'information-circle': 'Info', journal: 'Knowledge', key: 'Key', language: 'Translate', layers: 'Layers', leaf: 'Sprout', library: 'Bank', list: 'List',
  locate: 'Target', location: 'Location', 'lock-closed': 'Lock', 'log-out': 'LogOut', mail: 'Mail', map: 'Map', medal: 'Medal', medkit: 'HeartPulse', megaphone: 'Announce', mic: 'Mic', moon: 'Moon',
  'musical-note': 'Music', 'musical-notes': 'Music', navigate: 'Navigation', newspaper: 'Report', notifications: 'Bell', options: 'Sliders', 'paper-plane': 'Share', people: 'Users', 'people-circle': 'Users',
  person: 'User', 'person-add': 'Invite', 'person-circle': 'User', 'person-remove': 'RemoveUser', 'phone-portrait': 'Smartphone', 'pie-chart': 'PieChart', pin: 'Pin', pricetag: 'Tag', pricetags: 'Tag',
  pulse: 'HeartPulse', rainy: 'Rain', reader: 'Knowledge', receipt: 'Billing', refresh: 'Retry', reload: 'Retry', resize: 'Ruler', ribbon: 'Medal', rocket: 'Rocket', send: 'Send', server: 'Folder',
  settings: 'Settings', share: 'Share', 'share-social': 'Share', 'shield-checkmark': 'Approval', sparkles: 'Sparkles', speedometer: 'TokenUsage', star: 'Star', 'stats-chart': 'Report', stopwatch: 'Timer',
  storefront: 'ShoppingBag', subway: 'Train', sunny: 'Sun', 'swap-horizontal': 'Swap', 'swap-vertical': 'Swap', sync: 'Retry', thermometer: 'Temperature', ticket: 'Ticket', time: 'Clock', timer: 'Timer',
  today: 'Calendar', 'trail-sign': 'Milestone', train: 'Train', trash: 'Trash', 'trending-up': 'LineChart', trophy: 'Trophy', videocam: 'VideoCall', 'volume-high': 'Volume', wallet: 'Wallet', warning: 'Warning', wifi: 'Wifi'
};

export const jellyFor = (icon: IconName): JellyName | undefined => pairs[icon.replace(/-outline$/, '')];
