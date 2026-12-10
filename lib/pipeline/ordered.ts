/**
 * Emits results strictly in slot order, however they complete.
 *
 * settle(slot, value) may be called in any order. Slot N is emitted only once
 * slots 0..N-1 have settled; a `null` value (a scene that could not be written)
 * is skipped, and emitted indices stay contiguous (0, 1, 2, …).
 */
export function createOrderedEmitter<T>(onEmit: (index: number, value: T) => void | Promise<void>) {
  const settled = new Map<number, T | null>();
  let nextSlot = 0;
  let emitted = 0;
  let chain: Promise<void> = Promise.resolve();

  return {
    settle(slot: number, value: T | null): Promise<void> {
      if (settled.has(slot) || slot < nextSlot) throw new Error(`slot ${slot} settled twice`);
      settled.set(slot, value);
      chain = chain.then(async () => {
        while (settled.has(nextSlot)) {
          const v = settled.get(nextSlot)!;
          settled.delete(nextSlot);
          nextSlot++;
          if (v !== null) await onEmit(emitted++, v);
        }
      });
      return chain;
    },
    /** Resolves when everything settled so far has been emitted. */
    flush: () => chain,
    emittedCount: () => emitted,
    nextSlot: () => nextSlot,
  };
}
