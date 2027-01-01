import { expect } from 'bun:test';
import { act } from 'react';

/** Let asynchronous zero-delay reads settle while their real visibility and lifetime guards run. */
export async function awaitVisibleRead(ready: () => boolean) {
  for (let turn = 0; turn < 50 && !ready(); turn++)
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
  expect(ready()).toBe(true);
}
