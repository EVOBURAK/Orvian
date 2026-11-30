import type { IconName } from '../icons';

/**
 * Lordicon ücretsiz animasyonlu ikonları (Lottie JSON, Lordicon CDN).
 * Her kod, dosyanın içindeki "nm" adıyla doğrulandı. Ücretsiz lisans gereği uygulamada
 * "Animated icons by Lordicon.com" atfı gösterilir (Ayarlar › Hakkında ve giriş ekranı).
 * İnternet yoksa veya dosya yüklenemezse `fallback` Ionicons ikonu gösterilir.
 */
export type LordiconKey =
  | 'search' | 'home' | 'homeAlt' | 'confetti' | 'account' | 'book' | 'bookMorph' | 'chart' | 'layers' | 'avatar'
  | 'town' | 'savings' | 'trash' | 'fingerprint' | 'target' | 'trophy' | 'rocket' | 'lock' | 'eye' | 'arrow'
  | 'consultation' | 'clockTime' | 'clock' | 'globe' | 'bell' | 'help' | 'warning' | 'share' | 'history'
  | 'bookmark' | 'folder' | 'email' | 'chat' | 'phone' | 'inbox' | 'wifi' | 'tea' | 'basket' | 'ebook';

export const lordicons: Record<LordiconKey, { code: string; name: string; fallback: IconName }> = {
  search: { code: 'msoeawqm', name: '19-magnifier-zoom-search-outline', fallback: 'search' },
  home: { code: 'igpbsrza', name: '41-home-outline', fallback: 'home-outline' },
  homeAlt: { code: 'gmzxduhd', name: '63-home-outline', fallback: 'home-outline' },
  confetti: { code: 'lupuorrc', name: '1103-confetti-outline', fallback: 'sparkles-outline' },
  account: { code: 'dklbhvrt', name: '8-account-outline', fallback: 'person-circle-outline' },
  book: { code: 'stxtcyyo', name: '19-book-outline', fallback: 'book-outline' },
  bookMorph: { code: 'wxnxiano', name: '112-book-morph-outline', fallback: 'book-outline' },
  chart: { code: 'gqdnbnwt', name: '153-bar-chart-growth-outline', fallback: 'stats-chart-outline' },
  layers: { code: 'jvucoldz', name: '12-layes-outline', fallback: 'layers-outline' },
  avatar: { code: 'imamsnbq', name: '17-avatar-man-nodding-outline', fallback: 'person-outline' },
  town: { code: 'wlpxtupd', name: '2030-frysztak-town-outline', fallback: 'business-outline' },
  savings: { code: 'smauprql', name: '68-savings-outline', fallback: 'wallet-outline' },
  trash: { code: 'gsqxdxog', name: '185-trash-bin-outline', fallback: 'trash-outline' },
  fingerprint: { code: 'rqqkvjqf', name: '500-fingerprint-security-outline', fallback: 'finger-print-outline' },
  target: { code: 'iltqorsz', name: '134-target-outline', fallback: 'locate-outline' },
  trophy: { code: 'lewtedlh', name: '433-cup-prize-outline', fallback: 'trophy-outline' },
  rocket: { code: 'fttvwdlw', name: 'wired-outline-489-rocket-space', fallback: 'rocket-outline' },
  lock: { code: 'lbjtvqiv', name: 'wired-outline-94-lock-unlock', fallback: 'lock-closed-outline' },
  eye: { code: 'tyounuzx', name: '69-eye-outline', fallback: 'eye-outline' },
  arrow: { code: 'dzydjxom', name: '214-arrow-3', fallback: 'arrow-forward' },
  consultation: { code: 'zpxybbhl', name: '981-consultation-outline', fallback: 'chatbubbles-outline' },
  clockTime: { code: 'kbtmbyzy', name: '45-clock-time-outline', fallback: 'time-outline' },
  clock: { code: 'abgtphux', name: '67-clock-outline', fallback: 'time-outline' },
  globe: { code: 'gqzfzudq', name: '27-globe-outline', fallback: 'globe-outline' },
  bell: { code: 'ndydpcaq', name: '46-notification-bell-outline', fallback: 'notifications-outline' },
  help: { code: 'njjuilvq', name: '140-help-center-outline', fallback: 'help-buoy-outline' },
  warning: { code: 'rslnizbt', name: '56-warning-outline', fallback: 'warning-outline' },
  share: { code: 'iswjnpyk', name: '1-share-outline', fallback: 'share-outline' },
  history: { code: 'lefmybnc', name: '141-history-outline', fallback: 'time-outline' },
  bookmark: { code: 'wurbjznp', name: '20-bookmark-outline', fallback: 'bookmark-outline' },
  folder: { code: 'kpsnbsyj', name: '44-folder-outline', fallback: 'folder-outline' },
  email: { code: 'iicmtpsq', name: '59-email-outline', fallback: 'mail-outline' },
  chat: { code: 'uvextprq', name: '47-chat-outline', fallback: 'chatbubble-outline' },
  phone: { code: 'cnyeuzxc', name: '58-call-phone-outline', fallback: 'call-outline' },
  inbox: { code: 'itykargr', name: '9-inbox-outline', fallback: 'file-tray-outline' },
  wifi: { code: 'yvrjxxqj', name: '102-wifi-outline', fallback: 'wifi-outline' },
  tea: { code: 'hzomhqxz', name: '571-black-tea-outline', fallback: 'cafe-outline' },
  basket: { code: 'slkvcfos', name: '146-basket-trolley-shopping-card-outline', fallback: 'cart-outline' },
  ebook: { code: 'jqeuwnmb', name: '471-ebook-reader-outline', fallback: 'tablet-portrait-outline' },
};

export const lordiconUrl = (key: LordiconKey) => 'https://cdn.lordicon.com/' + lordicons[key].code + '.json';
export const LORDICON_CREDIT = 'Animated icons by Lordicon.com';
