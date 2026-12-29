import { Alert as NativeAlert } from 'react-native';
import type { IconName } from '../icons';

/*
 * UYGULAMA İÇİ ONAY PENCERESİ (28 Aralık 2026, kullanıcı: "geri al şeyi falan var ya, onu da uygulama içi yap").
 * Kullanımı React Native'in Alert'iyle aynı: `Alert.alert(başlık, açıklama, düğmeler)`. Pencereyi AppAlertHost çizer;
 * uygulamada bir tane, her Modal'ın içinde bir tane vardır ve en son açılanda görünür (iOS iç içe pencerede ikincisini
 * gösteremeyebiliyor). Pencere kapanırsa bekleyen soru alttaki ev sahibine geçer, kaybolmaz.
 */
export type AlertButton = { text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
export type AlertOptions = { /** Boşluğa dokununca ya da geri tuşuyla kapanır; "Vazgeç" düğmesi varsa zaten kapanır. */ cancelable?: boolean; icon?: IconName };
export type AlertItem = { id: number; title: string; message?: string; buttons: AlertButton[]; options: AlertOptions };

type Host = { notify: () => void };
const hosts: Host[] = [];
let queue: AlertItem[] = [];
let count = 0;
const changed = () => hosts.forEach((host) => host.notify());

export function addAlertHost(notify: () => void) {
  const host: Host = { notify };
  hosts.push(host);
  changed();
  return {
    current: () => hosts.at(-1) === host ? queue[0] : undefined,
    remove: () => { hosts.splice(hosts.indexOf(host), 1); changed(); },
  };
}

/** Cevap verildi: pencere kapanırken düğmenin işi çalışır. */
export function answerAlert(item: AlertItem, button?: AlertButton) {
  if (!queue.includes(item)) return;
  queue = queue.filter((other) => other !== item);
  changed();
  button?.onPress?.();
}

/** Boşluğa dokunma ve geri tuşu: "Vazgeç" ya da tek düğme sayılır. Seçim zorunluysa `undefined`. */
export function dismissal(item: AlertItem): { button?: AlertButton } | undefined {
  const cancel = item.buttons.find((button) => button.style === 'cancel') ?? (item.buttons.length === 1 ? item.buttons[0] : undefined);
  return cancel ? { button: cancel } : item.options.cancelable ? {} : undefined;
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options: AlertOptions = {}) {
    if (!hosts.length) { NativeAlert.alert(title, message, buttons, options); return; }
    queue = [...queue, { id: ++count, title, message, buttons: buttons?.length ? buttons : [{}], options }];
    changed();
  },
};
