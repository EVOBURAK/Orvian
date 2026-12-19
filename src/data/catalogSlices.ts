// Return to the event loop between slices so touches, a newer camera position
// or leaving the tab can cancel a scan. A microtask alone would starve input.
export async function runCatalogSlices(step: () => boolean, signal: AbortSignal) {
  while (!signal.aborted) {
    const deadline = performance.now() + 4;
    do {
      if (!step()) return true;
    } while (performance.now() < deadline);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return false;
}
