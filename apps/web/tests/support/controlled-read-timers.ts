import { expect, spyOn } from 'bun:test';
import { act } from 'react';

/** Drive the owner's read intervals without advancing unrelated editor or navigation timers. */
export function controlledReadTimers(...delays: number[]) {
  const timers = new Map<number, { delay: number; run: () => void }>();
  const nativeSetTimeout = globalThis.setTimeout;
  const nativeClearTimeout = globalThis.clearTimeout;
  let nextTimer = -1;
  const timerSpy = spyOn(globalThis, 'setTimeout').mockImplementation(((run, delay, ...args) => {
    if (!delays.includes(Number(delay))) return nativeSetTimeout(run, delay, ...args);
    const id = nextTimer--;
    timers.set(id, { delay: Number(delay), run: () => run(...args) });
    return id;
  }) as typeof setTimeout);
  const clearSpy = spyOn(globalThis, 'clearTimeout').mockImplementation(((id) => {
    if (!timers.delete(Number(id))) nativeClearTimeout(id);
  }) as typeof clearTimeout);
  return {
    timers,
    async fireNext() {
      const next = [...timers.entries()].sort((a, b) => a[1].delay - b[1].delay)[0];
      expect(next).toBeDefined();
      timers.delete(next![0]);
      await act(async () => next![1].run());
    },
    restore() {
      timerSpy.mockRestore();
      clearSpy.mockRestore();
    },
  };
}
