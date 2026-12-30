import type { IconName } from '../icons';
import type { JellyName } from './jellyNames';

/** Çizgi simgelerin renkli karşılıkları; sondaki "-outline" fark etmez. Burada olmayan simge çizgi kalır (components/JellyIcon JellyGlyph). */
const pairs: Record<string, JellyName> = {
  airplane: 'Plane', alarm: 'Alarm', 'alert-circle': 'Warning', apps: 'Layers', bag: 'ShoppingBag', bookmark: 'Bookmark', briefcase: 'Briefcase', bulb: 'Lightbulb',
  bed: 'Moon', cafe: 'Coffee', calendar: 'Calendar', camera: 'Camera', car: 'Car', 'car-sport': 'Car', cash: 'Wallet', cloud: 'Cloud', 'cloud-download': 'Cloud', 'cloud-offline': 'Cloud',
  'color-palette': 'Palette', compass: 'Compass', diamond: 'Gem', earth: 'Globe', film: 'Image', footsteps: 'Location', gift: 'Gift', 'git-compare': 'Navigation', globe: 'Globe', grid: 'Layers', heart: 'Like',
  'help-buoy': 'Lightbulb', image: 'Image', images: 'Image', 'information-circle': 'Info', journal: 'Knowledge', book: 'Knowledge', language: 'Translate', layers: 'Layers',
  locate: 'Target', location: 'Location', 'lock-closed': 'Lock', 'log-out': 'LogOut', map: 'Map', medal: 'Medal', megaphone: 'Announce', moon: 'Moon', navigate: 'Navigation',
  notifications: 'Bell', options: 'Settings', people: 'Users', person: 'User', 'person-add': 'Invite', 'person-circle': 'User', 'phone-portrait': 'Smartphone', pin: 'Pin',
  pricetag: 'Coupon', reader: 'Knowledge', ribbon: 'Medal', rocket: 'Rocket', settings: 'Settings', 'shield-checkmark': 'Approval', sparkles: 'Sparkles', star: 'Star',
  'stats-chart': 'TokenUsage', storefront: 'ShoppingBag', sunny: 'Sun', ticket: 'Ticket', time: 'Clock', trash: 'Trash', trophy: 'Trophy', 'volume-high': 'Volume', wallet: 'Wallet', warning: 'Warning',
};

export const jellyFor = (icon: IconName): JellyName | undefined => pairs[icon.replace(/-outline$/, '')];
