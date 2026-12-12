import { createHash } from 'node:crypto';
import type { Population } from '../../support/growth.ts';

export function populationPosition(name: string) {
  const base = 1_000_000_000 + createHash('sha256').update(name).digest().readUIntBE(0, 3) * 2_100_000;
  return (ordinal: number) => base + ordinal * 128;
}

// Record the actual route chosen by the fixture while the seeder builds each range.
export function partitionPositions(name: string) {
  const positionOf = populationPosition(name);
  const positions = new Map<number, number>();
  const finish: NonNullable<Population['finish']> = async (admin) => {
    for (const [partition, position] of positions) {
      await admin.query('UPDATE core.partition SET position = GREATEST(position, $2) WHERE partition_no = $1', [
        partition,
        position,
      ]);
    }
    positions.clear();
  };
  return {
    position(route: number, ordinal: number) {
      const partition = route >>> 4;
      const position = positionOf(ordinal);
      positions.set(partition, Math.max(positions.get(partition) ?? 0, position));
      return position;
    },
    finish,
  };
}
