/** Size against the usable window, including split view and dynamic type. */
export function windowLayout(available: number, fontScale: number) {
  const width = Math.max(0, Math.floor(available));
  const split = width >= Math.max(744, 680 * fontScale);
  const canvas = Math.min(width, split ? 1160 : 740);
  const gap = split ? 16 : 0;
  const leading = split ? Math.floor((canvas - gap) * 0.52) : canvas;
  const trailing = split ? canvas - leading - gap : canvas;
  const rail = Math.max(330, Math.floor(canvas * 0.4));
  return { split, canvas, leading, trailing, rail, gap };
}
