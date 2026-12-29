import { useEffect, useRef } from 'react';

/** Mesajlar bir Modal içinde: Android geri tuşu BackHandler'a değil pencerenin `onRequestClose`'una gelir. En üstteki katman önce kapanır. */
const layers: (() => void)[] = [];
export function closeTopLayer() {
  const close = layers.at(-1);
  close?.();
  return Boolean(close);
}
export function useBackLayer(active: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!active) return undefined;
    const layer = () => latest.current();
    layers.push(layer);
    return () => { layers.splice(layers.indexOf(layer), 1); };
  }, [active]);
}
