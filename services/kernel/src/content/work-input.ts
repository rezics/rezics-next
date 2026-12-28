import { partitionOf, routeOf } from '../route/route.ts';
import type { ContentWorkInput } from './work-contract.ts';

export function validateInput(input: ContentWorkInput): void {
  const route = routeOf(input.mediaId);
  const source = input.source;
  if (
    route === null ||
    !source ||
    partitionOf(route) !== source.partition ||
    !Number.isSafeInteger(source.epoch) ||
    source.epoch < 1 ||
    source.epoch > 2147483647 ||
    !Number.isSafeInteger(source.eventIndex) ||
    source.eventIndex < 0 ||
    source.eventIndex >= 1000 ||
    !/^[1-9][0-9]{0,18}$/.test(source.position) ||
    BigInt(source.position) > 9_223_372_036_854_775_807n
  )
    throw new TypeError('Invalid content work source');
}
