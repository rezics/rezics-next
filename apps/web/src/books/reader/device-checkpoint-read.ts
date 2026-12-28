import * as v from 'valibot';
import { readWithin } from '../../kernel/read-deadline';
import { deviceCheckpointResponseSchema, type DeviceCheckpoint } from './checkpoint-api';
import { bridgeForNativeHost } from './download-host';

export type DeviceCheckpointObservation =
  | { state: 'ready'; position: DeviceCheckpoint | null; discard?: (signal: AbortSignal) => Promise<boolean> }
  | { state: 'unavailable' };

/** A device position is scoped by the same viewer and exact download as the native write. */
export async function readDeviceCheckpoint(
  href: string | undefined,
  viewer: string,
  signal: AbortSignal,
): Promise<DeviceCheckpointObservation> {
  const bridge = bridgeForNativeHost();
  if (!href || !bridge?.readExactPosition) return { state: 'ready', position: null };
  try {
    const value = await readWithin(() => bridge.readExactPosition!({ href, viewer }), signal, 5_000);
    signal.throwIfAborted();
    const parsed = v.safeParse(deviceCheckpointResponseSchema, value);
    if (!parsed.success) return { state: 'unavailable' };
    const position = parsed.output.position;
    const remove = bridge.removeExactPosition?.bind(bridge);
    if (!position || !remove) return { state: 'ready', position };
    return {
      state: 'ready',
      position,
      discard: async (signal) => {
        const result = await readWithin(() => remove({ href, viewer, revision: position.revision }), signal, 5_000);
        return !!result && typeof result === 'object' && 'removed' in result && result.removed === true;
      },
    };
  } catch (error) {
    if (signal.aborted) throw error;
    return { state: 'unavailable' };
  }
}
