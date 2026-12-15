import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import type { Item, Statement } from './item.ts';
import type { SubjectReadRow } from './subject-reading-application.ts';
import { publicLinkInputSql, publicStoreLineageSql } from './book-detail-proof.ts';

export type PublicStamp = { epoch: number; revision: string; links: string; lineage: string };
export type BookPresentationBasis = {
  original: PublicStamp;
  target?: PublicStamp & { id: string };
  revision: number;
  digest: string;
  head: number;
};
type Display = { id: string; type: string; allowed: boolean; stamp: PublicStamp | null };

/** The title revision covers assertions and adoptions. Detail additionally
 * exposes rejected alternatives, including on an otherwise empty property. */
export function noRejectedAlternativeSql(route: string, id: string) {
  return `NOT EXISTS (SELECT FROM semantic.acceptance_current rejected
    WHERE (rejected.route,rejected.subject_id,rejected.context_id)=
      (${route},${id},'${GLOBAL_SUBJECT_CONTEXT}'::uuid) AND rejected.verdict='reject')`;
}

/** Capture at the native read that supplied the value. A later standalone
 * probe cannot bind an earlier label, withheld slot or reference. */
export function capturePublicStampSql(route: string, id: string) {
  return `SELECT jsonb_build_object('epoch',home.epoch,'revision',title.revision::text,
    'lineage',(${publicStoreLineageSql}),'links',(${publicLinkInputSql(route, id)}))
  FROM core.partition home JOIN semantic.title_input_home_revision title USING(partition_no)
  WHERE home.partition_no=(${route})/16 AND home.write_state='active' AND home.moved_to IS NULL
    AND ${noRejectedAlternativeSql(route, id)}
    AND NOT EXISTS (SELECT FROM semantic.account_agent_subject agent
      WHERE (agent.route,agent.subject_id)=(${route},${id}))`;
}

type Holder = { stamp: PublicStamp; head: number; count: number };
const holders = new WeakMap<SubjectReadRow[], Holder>();
const representations = new WeakMap<Item, BookPresentationBasis>();

function complete(stamp: PublicStamp | null): stamp is PublicStamp {
  return !!stamp?.epoch && !!stamp.links && !!stamp.lineage && !!stamp.revision;
}
export function rememberNativeBook(rows: SubjectReadRow[], stamp: PublicStamp | null, head: number, count: number) {
  if (complete(stamp) && count > 0 && count <= 8) holders.set(rows, { stamp, head, count });
}

/** A public literal citation is part of the native assertion. No dereference,
 * Source metadata, media or second Subject can enter through a reference. */
function literalCitation({ parts }: Statement['references'][number]) {
  const part = parts[0];
  if (
    parts.length !== 1 ||
    !part ||
    part.property.id !== 'schema:url' ||
    part.property.data_type !== 'url' ||
    part.value.type !== 'value' ||
    typeof part.value.content !== 'string'
  )
    return false;
  const url = URL.parse(part.value.content);
  return url?.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
}

/** Only original communal catalogue facts without account, Source, media
 * or personal attribution. Require every compact slot to have survived
 * disclosure, including any single noncreative classification reference. */
export function rememberPublicPresentation(
  subject: Item,
  rows: SubjectReadRow[],
  summary?: Display,
  reference?: Display,
) {
  const basis = holders.get(rows);
  if (
    !basis ||
    rows.length !== 1 ||
    !summary?.allowed ||
    summary.id !== subject.id ||
    rows[0]!.account !== null ||
    rows[0]!.release !== subject.release ||
    subject.sourceRecords.length ||
    !complete(summary.stamp) ||
    summary.stamp.epoch !== basis.stamp.epoch ||
    summary.stamp.lineage !== basis.stamp.lineage ||
    summary.stamp.revision !== basis.stamp.revision ||
    summary.stamp.links !== basis.stamp.links
  )
    return;
  const facts = Object.values(subject.statements).flat();
  if (facts.length + 1 !== basis.count) return;
  let linked = false;
  for (const statement of facts) {
    if (
      statement.qualifiers.length ||
      !statement.references.every(literalCitation) ||
      statement.value.type !== 'value' ||
      statement.rezics.revision !== 1 ||
      statement.rezics.release !== subject.release
    )
      return;
    if (statement.property.data_type === 'wikibase-item') {
      if (
        !reference?.allowed ||
        reference.id !== statement.value.content ||
        reference.type !== 'skos:Concept' ||
        !complete(reference.stamp) ||
        reference.stamp.lineage !== basis.stamp.lineage
      )
        return;
      linked = true;
    } else if (statement.property.data_type !== 'quantity' && statement.property.data_type !== 'time') return;
  }
  if (!!reference !== linked) return;
  representations.set(
    subject,
    Object.freeze({
      original: Object.freeze({ ...basis.stamp }),
      head: basis.head,
      digest: subject.release,
      revision: subject.revision,
      ...(reference && reference.stamp && { target: Object.freeze({ ...reference.stamp, id: reference.id }) }),
    }),
  );
}

export function publicPresentationOf(subject: Item) {
  return representations.get(subject);
}
