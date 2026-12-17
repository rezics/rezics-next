import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { checkSubjectInput } from '@rezics/definitions/validate';
import type { AssetIntake } from '../../packages/distribution/src/intake.ts';

export function checkedIntake(result: AssetIntake) {
  const index = new Map(result.records.map(({ id, item }) => [id, item]));
  const records = result.records.map((record) => {
    const { violations, targets } = checkSubjectInput(record.item, bundledRelease);
    if (violations.length) throw new Error('Invalid subject draft ' + record.id + ' ' + JSON.stringify(violations));
    const bindings = targets.map(({ id, pointer, targets }) => {
      const target = index.get(id);
      if (
        !target ||
        !targets.some((type) => type === target.type || bundledRelease.types[target.type]?.bases.includes(type))
      )
        throw new Error('Missing or incompatible target at ' + pointer);
      return { pointer, id, type: target.type, labels: target.labels };
    });
    return { ...record, bindings };
  });
  return { release: bundledDigest, ...result, records };
}
