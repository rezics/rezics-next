import { HOSTED_DEPTH_LIMIT } from './hosted-chapters-limits.ts';
import type { OrderedHostedPlacement } from './hosted-chapters-model.ts';

export type HostedPart = Readonly<{ occurrenceId: string; parentId: string | null; title: string }>;

type PathMember = Pick<OrderedHostedPlacement, 'kind' | 'occurrenceId' | 'parentId' | 'title'>;

type HostedPartPath =
  | Readonly<{ state: 'available'; parts: readonly HostedPart[] }>
  | Readonly<{ state: 'not-found' }>
  | Readonly<{ state: 'unavailable' }>;

/** Follow the product parent edges using exact point membership in one chosen revision. */
export async function collectHostedPartPath(
  firstPartId: string,
  readPlacement: (occurrenceId: string) => Promise<PathMember | null>,
): Promise<HostedPartPath> {
  const parts: HostedPart[] = [];
  const seen = new Set<string>();
  let id: string | null = firstPartId;
  while (id !== null) {
    if (parts.length >= HOSTED_DEPTH_LIMIT || seen.has(id)) return { state: 'unavailable' };
    seen.add(id);
    const placement = await readPlacement(id);
    if (!placement) return { state: 'not-found' };
    if (placement.kind !== 'part' || placement.occurrenceId !== id) return { state: 'unavailable' };
    parts.push({ occurrenceId: id, parentId: placement.parentId, title: placement.title });
    id = placement.parentId;
  }
  return { state: 'available', parts: parts.reverse() };
}
