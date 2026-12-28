import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { candidateContext } from '../../../subject/candidates';
import {
  relationSlotMatches,
  type RelationDraft,
  type RelationProposal,
  type RelationProposalResult,
  type RelationRead,
  type RelationTransport,
} from '../../../subject/relation-candidates';
import type { CreatedReader } from '../create-subject';
import { partSlot } from '../work-parts';
import { replacePosition } from '../work-parts-ordering';

export const track = 'schema:track';
const placement = 'wdt:P642';
export const concepts = ['skos:Concept'];
export const targets = ['schema:MusicRecording', 'schema:MusicComposition'];
export type TrackLookup = (id: string) => Promise<CreatedReader>;
export type TrackDraft = {
  target?: EntityPickerSubject | undefined;
  concept?: EntityPickerSubject | undefined;
  position: string;
  locator: string;
};
export type TrackRow = TrackDraft & {
  target: EntityPickerSubject;
  key: string;
  command?: RelationProposal;
  result?: RelationProposalResult;
};

export function trackField(read: RelationRead, holder: string) {
  if (
    !read.ok ||
    read.viewer !== 'signed-in' ||
    read.public.account ||
    read.public.subject.id !== holder ||
    read.public.subject.context !== candidateContext ||
    read.public.subject.type !== 'schema:MusicRelease' ||
    read.descriptor?.typeId !== read.public.subject.type ||
    !read.descriptor.releaseDigest ||
    read.authority?.disclosure !== 'available' ||
    read.authority.actions.state !== 'available' ||
    read.authority.actions.context !== candidateContext ||
    !read.authority.actions.operations.includes('subject.propose')
  )
    return;
  const { properties, definition, typeId } = read.descriptor;
  if (
    properties['schema:citation']?.datatype !== 'wikibase-item' ||
    !properties['schema:citation'].targets?.some((base) => base === typeId || definition.bases.includes(base)) ||
    properties['rezics:chapterLocator']?.datatype !== 'string' ||
    properties[track]?.relation?.order !== 'position'
  )
    return;
  return read.fields.find(
    (field) =>
      field.id === track &&
      field.datatype === 'wikibase-item' &&
      field.slotKey === placement &&
      targets.every((type) => field.targets.includes(type)) &&
      field.qualifiers.some((q) => q.id === 'schema:position' && q.datatype === 'string') &&
      field.qualifiers.some(
        (q) => q.id === placement && q.datatype === 'wikibase-item' && q.targets.includes('skos:Concept'),
      ),
  );
}

export function conflict(rows: TrackRow[], draft: TrackDraft, key?: string) {
  const others = rows.filter((row) => row.key !== key);
  if (
    draft.position &&
    (!/^[1-9][0-9]{0,3}$/.test(draft.position) || others.some((row) => row.position === draft.position))
  )
    return 'position';
  if (
    draft.target &&
    others.some(
      (row) =>
        row.target.id === draft.target?.id && (!row.concept || !draft.concept || row.concept.id === draft.concept.id),
    )
  )
    return 'placement';
}

const item = (id: string, content: string) => ({
  property: { id, data_type: 'wikibase-item' as const },
  value: { type: 'value' as const, content },
});

async function matches(entry: EntityPickerSubject, lookup: TrackLookup) {
  const response = await lookup(entry.id);
  if (response.state === 'unavailable') throw new Error('Unavailable identity');
  return (
    response.state === 'ready' &&
    response.identity?.id === entry.id &&
    response.identity.type === entry.types[0] &&
    response.identity.label === entry.title
  );
}

// An addition is never a correction. Even an exact match on the displayed position is insufficient.
export async function reviewTrack(
  row: TrackRow,
  holder: string,
  digest: string,
  transport: RelationTransport,
  lookup: TrackLookup,
  active: () => boolean,
): Promise<'unavailable' | 'changed' | 'occupied' | 'mismatch' | RelationProposal> {
  const draft: RelationDraft = replacePosition(
    {
      ...item(track, row.target.id),
      qualifiers: row.concept ? [item(placement, row.concept.id)] : [],
      references: [
        {
          parts: [
            item('schema:citation', holder),
            {
              property: { id: 'rezics:chapterLocator', data_type: 'string' },
              value: { type: 'value', content: row.locator },
            },
          ],
        },
      ],
    },
    row.position,
  );
  const slot = partSlot({ property: track, slotKey: placement }, draft);
  if (
    !slot ||
    slot.target !== row.target.id ||
    slot.key !== row.concept?.id ||
    !targets.includes(row.target.types[0] ?? '') ||
    (row.concept && row.concept.types[0] !== 'skos:Concept')
  )
    return 'mismatch';
  try {
    const current = await transport.read(slot);
    if (!active() || !current.ok) return 'unavailable';
    const field = trackField(current, holder);
    if (!field || current.descriptor?.releaseDigest !== digest || !relationSlotMatches(draft, slot, field))
      return 'changed';
    if (!current.page) return 'unavailable';
    if (current.page.candidates.length || current.page.next) return 'occupied';
    if (!(await matches(row.target, lookup)) || !active()) return 'mismatch';
    if (row.concept && !(await matches(row.concept, lookup))) return 'mismatch';
    return { id: holder, statement: draft, slot, basis: null, key: crypto.randomUUID() };
  } catch {
    return 'unavailable';
  }
}
