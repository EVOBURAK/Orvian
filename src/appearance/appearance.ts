import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { runtimeVersion } from 'expo-updates';
import { Appearance, AppState } from 'react-native';

/*
 * AYDINLIK / KARANLIK TEMA (29 Aralık 2026). Seçim küçük bir dosyada durur ve eşzamanlı okunur: ilk kare doğru temayla
 * çizilir, açılışta beyaz parlamaz. Tema değişince arayüz baştan kurulur (App.tsx `key`), çünkü renkler çizilirken çevrilir.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';

/** Bu iPhone derlemeleri kendini hep açık temada bildirir (app.json `userInterfaceStyle`): telefonun teması okunamaz. */
const alwaysLight = new Set(['1e0d66b642cc4d2321ffcbb0e48b93057585cd54', '929423388468b6bd19af19225cb1a25c5c84ab78', 'ed88c308477ca41b43b2c77dbd1b296dd0783547']);
export const followsPhone = !alwaysLight.has(runtimeVersion ?? '');

const store = () => new File(Paths.document, 'orvian-tema.txt');
function read(): ThemeChoice {
  try {
    const file = store();
    const value = file.exists ? file.textSync().trim() : '';
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch { return 'system'; }
}

let choice: ThemeChoice = read();
const systemDark = () => Appearance.getColorScheme() === 'dark';
let phoneDark = systemDark();
let dark = choice === 'dark' || (choice === 'system' && phoneDark);
/** Navigasyon sürerken telefonun teması değişirse (gün batımı) arayüz o an baştan kurulmaz; bitince uygulanır. */
let held = false;
let revision = 0;
const listeners = new Set<() => void>();
const switches = new Set<(dark: boolean) => void>();

/** Renk çevirisini açıp kapatan yer (install.ts). Arayüz baştan kurulmadan hemen önce çağrılır. */
export function onThemeSwitch(run: (dark: boolean) => void) {
  switches.add(run);
  run(dark);
}
export const isDark = () => dark;
export const themeChoice = () => choice;

function native() {
  // Klavye, sistem pencereleri, yerel sekme çubuğu ve cam da aynı temada olsun.
  try { Appearance.setColorScheme(choice === 'system' ? 'auto' : choice); } catch { /* eski sürüm */ }
}
function apply() {
  const next = choice === 'dark' || (choice === 'system' && phoneDark);
  if (next !== dark && !held) {
    dark = next;
    revision += 1;
    for (const run of switches) run(dark);
  }
  for (const listener of listeners) listener();
}

export function setThemeChoice(next: ThemeChoice) {
  if (next === choice) return;
  choice = next;
  try {
    const file = store();
    if (!file.exists) file.create();
    file.write(next);
  } catch { /* yazılamazsa seçim bu açılış için geçerli kalır */ }
  native();
  phoneDark = systemDark();
  apply();
}
export function holdTheme(value: boolean) {
  if (held === value) return;
  held = value;
  if (!value) apply();
}

if (choice !== 'system') native();
const follow = () => {
  const next = systemDark();
  if (choice !== 'system' || next === phoneDark) return;
  phoneDark = next;
  apply();
};
Appearance.addChangeListener(follow);
// iOS arka plana geçerken iki temanın görüntüsünü çeker ve kısa süreliğine değişim bildirir; öne gelince son durum okunur.
AppState.addEventListener('change', (state) => { if (state === 'active') follow(); });

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** `revision` tema her değiştiğinde artar: arayüz kökünün `key` değeri. */
export function useAppearance() {
  const version = useSyncExternalStore(subscribe, () => revision + ':' + choice);
  return { dark, choice, revision: Number(version.split(':')[0]) };
}
