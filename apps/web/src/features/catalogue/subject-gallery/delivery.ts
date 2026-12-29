import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import type { Stmt } from '../../pages/shared';
import { canonicalMediaId } from '../subject-artwork/read';
import { artworkType, visible, type GalleryTarget } from './model';

export type GalleryDelivery = { kind: 'artwork'; image?: Stmt | undefined };
export type MemberRequest = Pick<GalleryTarget, 'id' | 'type'> & {
  context: string;
  spoilerLevel: Reader['spoilerLevel'];
};
export type MemberRead = (member: MemberRequest, signal: AbortSignal) => Promise<GalleryDelivery | null>;

function current(subject: Subject, property: string, datatype: string, threshold: Reader['spoilerLevel']) {
  return ((subject.statements[property] ?? []) as unknown as Stmt[])
    .filter(
      (statement) =>
        statement.property.id === property &&
        statement.property.data_type === datatype &&
        (statement.rank === 'preferred' || statement.rank === 'normal') &&
        statement.value.type === 'value' &&
        visible(statement, threshold),
    )
    .sort((a, b) => Number(b.rank === 'preferred') - Number(a.rank === 'preferred'));
}

// Video choices are resolved together with work and occurrence policy in Kernel.
export function memberDelivery(subject: Subject, member: MemberRequest): GalleryDelivery | null {
  if (subject.id !== member.id || subject.context !== member.context || member.type !== artworkType) return null;
  if (subject.type !== artworkType) return null;
  const image = current(subject, 'schema:image', 'media', member.spoilerLevel).find(
    (row) => row.value.type === 'value' && canonicalMediaId(row.value.content),
  );
  return { kind: 'artwork', image };
}
