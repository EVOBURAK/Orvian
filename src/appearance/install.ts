import type { ComponentType } from 'react';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { onThemeSwitch } from './appearance';
import { darkColor, darkImage, darkRing, lightColor, lightImage, type ColorRole } from './darkColors';

/*
 * Renkleri çizim anında çevirir. React bileşenleri `jsx(tür, özellikler)` çağrısıyla kurulur; bu çağrının önüne geçilir ve
 * YALNIZ yerel görünümlerin (View, Text, resim…) renkleri çevrilir. Böylece her renk bir kez, son hâliyle çevrilir; ekran
 * kodu tek paletle yazılmaya devam eder. Karanlıkta renk görevine göre koyulaşır, aydınlıkta yalnız mor maviye döner.
 */
const roles: Record<string, ColorRole> = {
  backgroundColor: 'fill', color: 'text', tintColor: 'text', textDecorationColor: 'text',
  borderColor: 'line', borderTopColor: 'line', borderBottomColor: 'line', borderLeftColor: 'line', borderRightColor: 'line',
  borderStartColor: 'line', borderEndColor: 'line', borderBlockColor: 'line',
};
/** Stil dışında verilen renkler. */
const propRoles: Record<string, ColorRole> = {
  tintColor: 'text', placeholderTextColor: 'text', selectionColor: 'text', cursorColor: 'text', color: 'text',
  nativeContainerBackgroundColor: 'fill', trackColorForFalse: 'fill', trackTintColor: 'fill',
};

type Style = Record<string, unknown>;
let cache = new WeakMap<object, unknown>();
let dark = false;
const paint = (color: string, role: ColorRole) => (dark ? darkColor(color, role) : lightColor(color));
function themedStyle(style: unknown): unknown {
  if (!style || typeof style !== 'object') return style;
  const known = cache.get(style);
  if (known) return known;
  let result: unknown = style;
  if (Array.isArray(style)) {
    let changed = false;
    const next = style.map((item) => { const mapped = themedStyle(item); if (mapped !== item) changed = true; return mapped; });
    if (changed) result = next;
  } else {
    let copy: Style | undefined;
    for (const key in style as Style) {
      const role = roles[key];
      if (!role && key !== 'experimental_backgroundImage' && key !== 'boxShadow') continue;
      const value = (style as Style)[key];
      if (typeof value !== 'string') continue;
      const mapped = role ? paint(value, role) : !dark ? lightImage(value) : key === 'boxShadow' ? darkRing(value) : darkImage(value);
      if (mapped !== value) (copy ??= { ...(style as Style) })[key] = mapped;
    }
    if (copy) result = copy;
  }
  cache.set(style, result);
  return result;
}

type Props = Record<string, unknown>;
function themedHost(props: Props): Props {
  let copy: Props | undefined;
  const style = themedStyle(props.style);
  if (style !== props.style) copy = { ...props, style };
  // Camın rengi zemin olarak çevrildi (parts); yerel görünümde bir daha çevrilmez.
  if ('glassEffectStyle' in props) return copy ?? props;
  for (const key in propRoles) {
    const value = props[key];
    if (typeof value !== 'string') continue;
    const mapped = paint(value, propRoles[key]);
    if (mapped !== value) (copy ??= { ...props })[key] = mapped;
  }
  return copy ?? props;
}

/** Rengi yerel tarafa işleyip veren ya da kendi teması olan bileşenler, kurulurken çevrilir. */
const parts = new Map<unknown, (props: Props) => Props>([
  [LinearGradient, (props) => (Array.isArray(props.colors)
    ? { ...props, colors: props.colors.map((color) => (typeof color === 'string' ? paint(color, 'fill') : color)) } : props)],
  [BlurView, (props) => (!dark || props.pinned || typeof props.tint !== 'string' ? props : { ...props, tint: props.tint === 'light' ? 'dark' : props.tint.replace('Light', 'Dark') })],
  [GlassView, (props) => (props.pinned ? props : { ...props, ...(dark ? { colorScheme: 'dark' } : null),
    ...(typeof props.tintColor === 'string' ? { tintColor: paint(props.tintColor, 'fill') } : null) })],
  [StatusBar as ComponentType, (props) => (dark && props.style === 'dark' ? { ...props, style: 'light' } : props)],
]);

type Create = (type: unknown, props: Props | null, ...rest: unknown[]) => unknown;
function wrap(create: Create): Create {
  return function themed(type, props, ...rest) {
    if (props) {
      if (typeof type === 'string') return create(type, themedHost(props), ...rest);
      const part = parts.get(type);
      if (part) return create(type, part(props), ...rest);
    }
    return create(type, props, ...rest);
  };
}

function add(target: Record<string, Create>, names: string[]) {
  for (const name of names) if (typeof target[name] === 'function') target[name] = wrap(target[name]);
}
add(require('react/jsx-runtime'), ['jsx', 'jsxs']);
add(require('react'), ['createElement']);
if (__DEV__) add(require('react/jsx-dev-runtime'), ['jsxDEV']);

onThemeSwitch((next) => { dark = next; cache = new WeakMap(); });
