import * as v from 'valibot';

/** Optional on an ordinary file. The statement identifies one particular adopted crop. */
export const coverCrop = {
  statement: v.exactOptional(v.pipe(v.string(), v.uuid())),
  aspectRatio: v.exactOptional(v.pipe(v.number(), v.finite(), v.minValue(1 / 64), v.maxValue(64))),
  zoom: v.exactOptional(v.pipe(v.number(), v.integer(), v.minValue(100), v.maxValue(300))),
};

const crop = v.object(coverCrop);
export function validCoverCrop(value: unknown) {
  return v.is(crop, value);
}
