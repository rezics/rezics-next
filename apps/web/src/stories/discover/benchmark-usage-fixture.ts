import type { BenchmarkUsagePage } from '../../benchmarks/api';

// A full window and one older day. Both ends require precision beyond a cents display.
export function benchmarkUsageFixture(before: string | null): BenchmarkUsagePage {
  const rows = Array.from({ length: 31 }, (_, index) => ({
    day: '2026-05-' + String(31 - index).padStart(2, '0'),
    calls: String(5 + index),
    held: index === 0 || index === 30 ? '1' : '0',
    released: index === 0 ? '1' : '0',
    inputTokens: String(1440 + 256 * index),
    outputTokens: String(260 + 48 * index),
    costPicoUsd: index === 0 ? '1' : String(3900000000 + 240000000 * index),
    heldPicoUsd: index === 0 ? '23000000000' : index === 30 ? '9007199254740993' : '0',
  })).filter((row) => !before || row.day < before);
  const days = rows.slice(0, 30);
  return { days, ...(rows.length > 30 && { nextBefore: days[29]!.day }) };
}
