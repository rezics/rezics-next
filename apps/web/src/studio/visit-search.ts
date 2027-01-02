import * as v from 'valibot';
import { hostedId } from './hosted-contract';

export const searchSchema = v.pipe(
  v.strictObject({
    title: v.optional(hostedId),
    titleEditor: v.optional(hostedId),
    order: v.optional(hostedId),
    orderEditor: v.optional(hostedId),
    catalogueId: v.optional(hostedId),
    postId: v.optional(hostedId),
    section: v.optional(v.picklist(['drafts', 'history', 'create', 'game'])),
    books: v.optional(v.picklist(['1', 'new'])),
    manuscript: v.optional(hostedId),
    chapter: v.optional(v.union([v.picklist(['new', 'drafts']), hostedId])),
    outlineRevision: v.optional(hostedId),
    append: v.optional(v.literal('1')),
    points: v.optional(v.picklist(['1', 'publish'])),
    prepare: v.optional(v.literal('1')),
    import: v.optional(v.literal('1')),
    stageId: v.optional(hostedId),
    eraseDocument: v.optional(hostedId),
    eraseRevision: v.optional(hostedId),
    ownerAccount: v.optional(hostedId),
    ownerEpoch: v.optional(
      v.pipe(
        v.string(),
        v.regex(/^(0|[1-9][0-9]*)$/),
        v.check((value) => Number.isSafeInteger(Number(value))),
      ),
    ),
    cursor: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
    draftCursor: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(32768))),
  }),
  v.check(({ section, ...other }) => section !== 'game' || Object.values(other).every((value) => value === undefined)),
  // Starting a book has no existing document, viewer comparison or page continuation.
  v.check(({ books, ...other }) => books !== 'new' || Object.values(other).every((value) => value === undefined)),
  // A handoff link must never enter the full Book loader or carry an owner observation.
  v.check(({ title, titleEditor, order, orderEditor, ...other }) => {
    const targets = [title, titleEditor, order, orderEditor].filter(Boolean);
    return !targets.length || (targets.length === 1 && Object.values(other).every((value) => value === undefined));
  }),
  v.check(
    ({ catalogueId, ownerAccount, ownerEpoch, eraseDocument, eraseRevision, ...other }) =>
      (eraseDocument === undefined && eraseRevision === undefined) ||
      (catalogueId !== undefined &&
        ownerAccount !== undefined &&
        ownerEpoch !== undefined &&
        eraseDocument !== undefined &&
        eraseRevision !== undefined &&
        Object.values(other).every((value) => value === undefined)),
  ),
  v.check(
    (value) =>
      !value.section || !(value.catalogueId || value.postId || value.books || value.cursor || value.draftCursor),
  ),
  v.check((value) => !(value.catalogueId && value.postId) && !(value.books && (value.catalogueId || value.postId))),
  v.check(
    (value) => !(value.append || value.points || value.prepare || value.import) || value.catalogueId !== undefined,
  ),
  // A document address opens its working head. Only a verified occurrence can replace an outline pin.
  v.check((input) => {
    const { manuscript, chapter, outlineRevision, catalogueId, ownerAccount } = input;
    if (!chapter && !manuscript) return !outlineRevision;
    if (
      !catalogueId ||
      !ownerAccount ||
      input.append ||
      input.points ||
      input.prepare ||
      input.import ||
      input.draftCursor
    )
      return false;
    if (!chapter) return !outlineRevision;
    if (chapter === 'new' || chapter === 'drafts') return !manuscript && !outlineRevision;
    return Boolean(outlineRevision && manuscript !== catalogueId);
  }),
  v.check((value) => value.points !== 'publish' || Boolean(value.ownerAccount && !value.append && !value.draftCursor)),
  v.check((value) => !value.prepare || !(value.append || value.points || value.import)),
  v.check((value) => !value.import || !(value.append || value.points)),
  v.check((value) => !value.stageId || value.prepare === '1'),
  v.check(
    (value) =>
      (value.ownerAccount === undefined && value.ownerEpoch === undefined) ||
      (value.catalogueId !== undefined && value.ownerAccount !== undefined && value.ownerEpoch !== undefined),
  ),
);

export type StudioSearch = v.InferOutput<typeof searchSchema>;

// URLSearchParams and Router can enumerate the same search fields in different
// orders after an in-place stage write. Keep the authoring visit keyed by values.
export function visitIdentity(search: StudioSearch) {
  return Object.entries(search)
    .filter(([key, value]) => key !== 'stageId' && value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
}
