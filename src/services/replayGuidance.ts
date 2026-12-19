// Manual replay is derived from the latest fix. Never repeat a recorded
// "turn now" from an earlier step or say "arrived" before the session does.
export type ReplayPrompt =
  | { kind: 'turn' }
  | { kind: 'metres' | 'kilometres'; amount: number }
  | { kind: 'continue' }
  | { kind: 'approach-arrival' };

export function replayPrompt(
  metres: number, directAt: number, approachAt: number, arrival: boolean, straight: boolean,
): ReplayPrompt | undefined {
  if (!Number.isFinite(metres) || metres < 0 || !Number.isFinite(directAt) || directAt <= 0) return;
  if (arrival) return { kind: metres <= approachAt ? 'approach-arrival' : 'continue' };
  if (straight) return { kind: 'continue' };
  if (metres <= directAt) return { kind: 'turn' };
  // Match the model's actual vocabulary. When a precise prefix isn't
  // available, keep the driver on the current leg until the regular alert.
  if (metres >= 17.5 && metres <= 520) {
    const step = metres > 225 ? 10 : 5;
    return { kind: 'metres', amount: Math.round(metres / step) * step };
  }
  for (const amount of [1, 2, 3, 5]) {
    if (Math.abs(metres - amount * 1000) <= 40) return { kind: 'kilometres', amount };
  }
  return { kind: 'continue' };
}
