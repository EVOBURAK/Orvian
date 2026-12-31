type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
};

// One counter per account and installation. UI remounts, StrictMode, returning
// from the background and switching tabs all reuse the same launch.
export function createOfferTracker(storage: Storage) {
  const launches = new Map<string, Promise<boolean>>();
  const key = (id: string) => 'orvian.plus.second-launch.v1.' + id;

  async function visit(id: string) {
    try {
      const previous = await storage.getItem(key(id));
      if (previous == null) await storage.setItem(key(id), 'first');
      return previous === 'first';
    } catch { return false; }
  }

  return {
    due(id: string) {
      let launch = launches.get(id);
      if (!launch) {
        launch = visit(id);
        launches.set(id, launch);
      }
      return launch;
    },
    // Consume only after the card mounts. A navigation session or unavailable
    // store shouldn't silently discard the user's only opportunity.
    shown(id: string) {
      launches.set(id, Promise.resolve(false));
      return storage.setItem(key(id), 'shown').catch(() => undefined);
    },
  };
}
