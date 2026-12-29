import type { EffectCoordinates } from '../events/effects.ts';

export type CanonicalGenerationDelivery = Readonly<{ partition: number; generation: string }>;
export type CanonicalGenerationWitness = Readonly<{
  partition: number;
  canonicalGeneration: string;
  revision: string;
  complete: boolean;
}>;

const maximumSerial = 9223372036854775807n;
export function validGeneration(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= maximumSerial;
}

export function nativeHome(event: EffectCoordinates): number {
  const source = /^urn:rezics:log:(0|[1-9][0-9]*)\.([1-9][0-9]*)$/.exec(event.source);
  const partition = Number(source?.[1]);
  const epoch = Number(source?.[2]);
  if (
    !source ||
    !Number.isInteger(partition) ||
    partition < 0 ||
    partition > 4095 ||
    !Number.isInteger(epoch) ||
    epoch < 1 ||
    epoch > 2147483647 ||
    !/^[0-9]{19}$/.test(event.sequence) ||
    BigInt(event.sequence) < 1n ||
    BigInt(event.sequence) > maximumSerial
  )
    throw new TypeError('Invalid native canonical generation envelope');
  return partition;
}
