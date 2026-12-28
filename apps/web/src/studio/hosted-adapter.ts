import { HostedSourceConsentVisit } from './hosted-source-consent';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { bookTocIndex, bookTocRows } from './book-toc';
import {
  sameBookDocument,
  sameBookSource,
  type BookConsentSource,
  type BookDocument,
  type BookOrganizerPort,
  type BookPlacement,
  type BookStructure,
  type PublicationTarget,
  type StudioResult,
} from './contract';
import {
  hostedKey,
  hostedTarget,
  hostedChapterFor,
  sameHostedSource,
  sameHostedTarget,
  type HostedOwnerViewer,
  hostedBindLanguage,
  type HostedBindLanguage,
  type HostedBook,
  type HostedBookNative,
  type HostedCreate,
  type HostedDocumentTarget,
  type HostedPlacement,
  type HostedPostTarget,
  type HostedPublish,
  type HostedRevise,
  type HostedTarget,
  type HostedTargetResolver,
} from './hosted-contract';
import { hostedFailure } from './hosted-native';
import { hostedBookStructure, hostedOccurrenceId } from './hosted-structure';

export type HostedBookPublicationInput = Readonly<{
  target: Extract<PublicationTarget, { kind: 'book' }>;
  /** Required even for a first release. A failed read must never be interpreted as null. */
  expectedPublicationId: string | null;
  /** Only the explicit withdrawal review can opt into the native empty-manifest command. */
  withdrawal?: boolean;
  idempotencyKey: string;
}>;
type Change = Parameters<BookOrganizerPort['change']>[0];
/** A reviewed set of new manuscript placements takes the same complete-outline
 * save and recovery path as the organizer's single insert. */
export type ChapterInsertion = Omit<Change, 'change'> & {
  change: {
    kind: 'insert-chapters';
    parentOccurrenceId: string | null;
    beforeOccurrenceId: string | null;
    chapters: readonly { title: string; document: HostedDocumentTarget }[];
  };
};
export type ChapterUpdates = Omit<Change, 'change'> & {
  change: {
    kind: 'update-chapters';
    updates: readonly { occurrenceId: string; before: HostedDocumentTarget; after: HostedDocumentTarget }[];
  };
};
export const chapterGroupLimit = 20;
type Attempt = {
  signature: string;
  key: string;
  unresolved: boolean;
  command:
    | { kind: 'create'; body: HostedCreate }
    | { kind: 'bind-language'; catalogueId: string; occurrenceId: string; body: HostedBindLanguage }
    | {
        kind: 'revise';
        catalogueId: string;
        body: HostedRevise;
        reviewedLanguages?: Readonly<Record<string, string | null>>;
      }
    | { kind: 'publish'; catalogueId: string; body: HostedPublish; reviewed: readonly HostedPlacement[] };
};
const stale = () => hostedFailure('stale', m.studio_reload_structure({}, { locale: getLocale() }));
const invalid = () => hostedFailure('invalid', m.studio_placement_invalid({}, { locale: getLocale() }));
const ended = () => hostedFailure('denied', m.studio_visit_ended({}, { locale: getLocale() }));

/** One private visit. Only placement metadata is retained; drafts and document bodies stay with StudioPort. */
export class HostedBookAdapter implements BookOrganizerPort {
  private book: HostedBook | null = null;
  private attempt: Attempt | null = null;
  private busy = false;

  constructor(
    private readonly native: HostedBookNative,
    private readonly current: () => boolean,
    private readonly resolveTarget: HostedTargetResolver,
    private readonly consentOptions?: Omit<ConstructorParameters<typeof HostedSourceConsentVisit>[0], 'isCurrent'>,
    private readonly viewer?: HostedOwnerViewer,
  ) {}

  isCurrent = (): boolean => this.current();
  canBindChapterLanguage = (): boolean => typeof this.native.bindLanguage === 'function';
  hasUnresolvedCommand = (): boolean => Boolean(this.attempt?.unresolved);
  currentStructure = (): BookStructure | null => (this.book ? hostedBookStructure(this.book) : null);
  chapterTargets = () =>
    this.book?.placements.flatMap((placement) =>
      placement.kind === 'chapter' ? [structuredClone(placement.target)] : [],
    ) ?? [];

  createSourceConsent = async (
    source: BookConsentSource,
    signal: AbortSignal,
  ): Promise<StudioResult<HostedSourceConsentVisit>> => {
    const book = this.book;
    if (!this.current() || signal.aborted || !book || !this.consentOptions) return ended();
    if ('documentId' in source) return invalid();
    const { catalogueId, revisionId } = book.revision;
    const current = () => this.current() && !signal.aborted && this.book === book;
    let target: HostedPostTarget;
    if ('target' in source) {
      const { occurrenceId, language, title, target: observed } = source;
      if (
        source.catalogueId !== catalogueId ||
        source.revisionId !== revisionId ||
        book.defaultLanguages?.[occurrenceId] === language ||
        !book.placements.some((row) => row.occurrenceId === occurrenceId && row.kind === 'chapter')
      )
        return stale();
      // Recheck just the selected alternative. A canonical fallback cannot establish its Post or Thread.
      const { readHostedDraftLanguages } = await import('./hosted-actions');
      if (!current()) return ended();
      const result = await readHostedDraftLanguages({
        data: {
          catalogueId,
          revisionId,
          occurrenceId,
          query: { language },
          expectedViewer: this.consentOptions.viewer,
          locale: getLocale(),
        },
        signal,
      });
      if (!current()) return ended();
      if (!result.ok) return result;
      if (!('occurrence' in result.value)) return stale();
      const row = result.value.occurrence;
      if (
        row.selectedLanguage !== language ||
        row.title !== title ||
        !('postId' in row.target) ||
        !sameHostedTarget(row.target, observed)
      )
        return stale();
      target = row.target;
    } else {
      const resolved = await this.target(source, signal);
      if (!resolved.ok) return resolved;
      if (!current()) return ended();
      if (!('postId' in resolved.value)) return invalid();
      target = resolved.value;
    }
    const visit = new HostedSourceConsentVisit({ ...this.consentOptions, isCurrent: current });
    visit.select({ catalogueId, target });
    return { ok: true, value: visit };
  };

  private async exclusive<T>(signal: AbortSignal, run: () => Promise<StudioResult<T>>): Promise<StudioResult<T>> {
    if (!this.current() || signal.aborted) return ended();
    if (this.busy) return hostedFailure('unavailable', m.studio_book_busy({}, { locale: getLocale() }));
    this.busy = true;
    try {
      const result = await run();
      if (!this.current() || signal.aborted) {
        this.book = null;
        if (this.current() && this.attempt?.unresolved)
          return hostedFailure('uncertain', m.studio_command_interrupted({}, { locale: getLocale() }));
        return ended();
      }
      return result;
    } catch {
      return this.attempt?.unresolved
        ? hostedFailure('uncertain', m.studio_result_unknown({}, { locale: getLocale() }))
        : invalid();
    } finally {
      this.busy = false;
    }
  }

  load = (catalogueId: string, signal: AbortSignal, revisionId?: string): Promise<StudioResult<BookStructure>> =>
    this.exclusive(signal, async () => {
      if (this.hasUnresolvedCommand())
        return hostedFailure('uncertain', m.studio_recover_pending({}, { locale: getLocale() }));
      this.book = null;
      const result = await this.native.read(
        { catalogueId, kind: 'structure', ...(revisionId ? { revisionId } : {}) },
        signal,
      );
      if (!result.ok) return result;
      if (
        result.value.revision.catalogueId !== catalogueId ||
        result.value.revision.kind !== 'structure' ||
        (revisionId && result.value.revision.revisionId !== revisionId)
      )
        return invalid();
      const structure = hostedBookStructure(result.value);
      this.book = structuredClone(result.value);
      return { ok: true, value: structure };
    });

  readPublication = (
    catalogueId: string,
    signal: AbortSignal,
    revisionId?: string,
  ): Promise<StudioResult<HostedBook>> =>
    this.exclusive(signal, async () => {
      const result = await this.native.read(
        { catalogueId, kind: 'publication', ...(revisionId ? { revisionId } : {}) },
        signal,
      );
      if (
        result.ok &&
        (result.value.revision.catalogueId !== catalogueId ||
          result.value.revision.kind !== 'publication' ||
          (revisionId && result.value.revision.revisionId !== revisionId))
      )
        return invalid();
      if (result.ok) hostedBookStructure(result.value);
      return result;
    });

  private replay(signature: string, key: string): StudioResult<Attempt | null> {
    if (!v.is(hostedKey, key)) return invalid();
    if (this.attempt?.key === key)
      return this.attempt.signature === signature
        ? { ok: true, value: this.attempt }
        : hostedFailure('invalid', m.studio_operation_mismatch({}, { locale: getLocale() }));
    if (this.hasUnresolvedCommand())
      return hostedFailure('uncertain', m.studio_pending_operation({}, { locale: getLocale() }));
    return { ok: true, value: null };
  }

  private async execute(attempt: Attempt, signal: AbortSignal): Promise<StudioResult<HostedBook>> {
    this.attempt = attempt;
    attempt.unresolved = true;
    const command = attempt.command;
    const owner = this.viewer ? ([this.viewer] as const) : ([] as const);
    const result =
      command.kind === 'create'
        ? await this.native.create(command.body, attempt.key, signal)
        : command.kind === 'bind-language'
          ? this.native.bindLanguage
            ? await this.native.bindLanguage(
                command.catalogueId,
                command.occurrenceId,
                command.body,
                attempt.key,
                signal,
                ...owner,
              )
            : hostedFailure('unavailable', 'Chapter language association is unavailable.')
          : command.kind === 'revise'
            ? await this.native.revise(command.catalogueId, command.body, attempt.key, signal, ...owner)
            : await this.native.publish(command.catalogueId, command.body, attempt.key, signal, ...owner);
    if (!this.current() || signal.aborted) return ended();
    if (!result.ok) {
      attempt.unresolved = result.error.kind === 'uncertain' || result.error.kind === 'unavailable';
      return result;
    }
    const expectedCatalogue = command.kind === 'create' ? command.body.postId : command.catalogueId;
    const expectedKind = command.kind === 'publish' ? 'publication' : 'structure';
    if (
      result.value.revision.catalogueId !== expectedCatalogue ||
      result.value.revision.kind !== expectedKind ||
      result.value.revision.gamebookEntryId !==
        (command.kind === 'publish' ? command.body.gamebookEntryId : undefined) ||
      result.value.revision.sourceRevisionId !== (command.kind === 'publish' ? command.body.expectedRevisionId : null)
    )
      return hostedFailure('uncertain', m.studio_book_read_failed({}, { locale: getLocale() }));
    hostedBookStructure(result.value);
    if (command.kind === 'publish' || command.kind === 'revise') {
      // Freeze the full native addresses for recovery. The view omits a Post's Thread.
      const expected = command.kind === 'publish' ? command.reviewed : command.body.placements;
      if (
        result.value.placements.length !== expected.length ||
        result.value.placements.some((item, index) => {
          const prior = expected[index];
          return (
            prior?.occurrenceId !== item.occurrenceId ||
            prior.kind !== item.kind ||
            prior.parentId !== item.parentId ||
            prior.title !== item.title ||
            (command.kind === 'revise' &&
              command.reviewedLanguages !== undefined &&
              (prior.position !== item.position ||
                (command.reviewedLanguages[item.occurrenceId] ?? null) !==
                  (result.value.defaultLanguages?.[item.occurrenceId] ?? null))) ||
            (item.kind === 'chapter' &&
              (prior.kind !== 'chapter' ||
                (command.kind === 'revise' && prior.chapterRole !== item.chapterRole) ||
                !sameHostedTarget(prior.target, item.target)))
          );
        })
      )
        return hostedFailure('uncertain', m.studio_book_read_failed({}, { locale: getLocale() }));
    }
    attempt.unresolved = false;
    if (expectedKind === 'structure') this.book = structuredClone(result.value);
    return result;
  }

  /** Attach a catalogue to an existing Content Post; this does not create another draft or document store. */
  create = (input: HostedCreate, idempotencyKey: string, signal: AbortSignal): Promise<StudioResult<BookStructure>> =>
    this.exclusive(signal, async () => {
      const signature = JSON.stringify(['create', input]);
      const replay = this.replay(signature, idempotencyKey);
      if (!replay.ok) return replay;
      const result = await this.execute(
        replay.value ?? {
          signature,
          key: idempotencyKey,
          unresolved: false,
          command: { kind: 'create', body: structuredClone(input) },
        },
        signal,
      );
      return result.ok ? { ok: true, value: hostedBookStructure(result.value) } : result;
    });

  private async target(
    document: BookDocument,
    signal: AbortSignal,
    recheck = false,
  ): Promise<StudioResult<HostedTarget>> {
    const catalogueId = this.book?.revision.catalogueId;
    if (!catalogueId || ('documentId' in document && !hostedChapterFor(catalogueId, document))) return invalid();
    const known = this.book?.placements.find(
      (placement) => placement.kind === 'chapter' && sameBookDocument(placement.target, document),
    );
    if (!recheck && known?.kind === 'chapter') return { ok: true, value: { ...known.target } };
    const result = await this.resolveTarget(document, signal);
    if (!result.ok) return result;
    return v.is(hostedTarget, result.value) &&
      sameBookDocument(result.value, document) &&
      hostedChapterFor(catalogueId, result.value)
      ? result
      : invalid();
  }

  change = (
    input: Change | ChapterInsertion | ChapterUpdates,
    signal: AbortSignal,
  ): Promise<StudioResult<BookStructure>> =>
    this.exclusive(signal, async () => {
      const signature = JSON.stringify(['revise', input]);
      const replay = this.replay(signature, input.idempotencyKey);
      if (!replay.ok) return replay;
      let attempt = replay.value;
      if (!attempt) {
        const book = this.book;
        if (
          !book ||
          book.revision.catalogueId !== input.catalogueId ||
          book.revision.revisionId !== input.expectedRevision
        )
          return stale();
        const structure = hostedBookStructure(book);
        const rows = bookTocRows(structure);
        let placements = [...structure.placements];
        const change = structuredClone(input.change);
        const single = 'occurrenceId' in change;
        const selected = single ? placements.find((entry) => entry.occurrenceId === change.occurrenceId) : null;
        if (single && !selected) return invalid();
        if (change.kind === 'bind-language' || change.kind === 'remove-language') {
          if (selected?.target.kind !== 'chapter' || !this.native.bindLanguage) return invalid();
          let association: Pick<HostedBindLanguage, 'title' | 'target' | 'makeDefault'>;
          if (change.kind === 'remove-language') {
            if (change.language === selected.defaultLanguage) return invalid();
            association = { title: selected.title, target: null };
          } else {
            const target = await this.target(change.document, signal);
            if (!target.ok) return target;
            association = { title: change.title, target: target.value, makeDefault: change.makeDefault };
          }
          const body = v.safeParse(hostedBindLanguage, {
            expectedRevisionId: input.expectedRevision,
            language: change.language,
            ...association,
          });
          if (!body.success) return invalid();
          attempt = {
            signature,
            key: input.idempotencyKey,
            unresolved: false,
            command: {
              kind: 'bind-language',
              catalogueId: input.catalogueId,
              occurrenceId: change.occurrenceId,
              body: body.output,
            },
          };
        } else {
          if (change.kind === 'remove') {
            const removed = new Set(
              rows
                .filter(
                  (row) =>
                    row.placement.occurrenceId === change.occurrenceId || row.ancestors.includes(change.occurrenceId),
                )
                .map((row) => row.placement.occurrenceId),
            );
            placements = placements.filter((entry) => !removed.has(entry.occurrenceId));
          } else if (change.kind === 'rename') {
            placements = placements.map((entry) => (entry === selected ? { ...entry, title: change.title } : entry));
          } else if (change.kind === 'update-chapters') {
            const { updates } = change;
            if (!this.viewer || !updates.length || updates.length > chapterGroupLimit) return invalid();
            const pending = new Map(updates.map((update) => [update.occurrenceId, update]));
            if (pending.size !== updates.length) return invalid();
            for (const [index, entry] of placements.entries()) {
              const update = pending.get(entry.occurrenceId);
              if (!update) continue;
              const { before, after } = update;
              if (
                entry.target.kind !== 'chapter' ||
                !('documentId' in before) ||
                !sameBookDocument(entry.target.document, before) ||
                !sameBookSource(before, after) ||
                sameBookDocument(before, after)
              )
                return invalid();
              placements[index] = { ...entry, target: { kind: 'chapter', document: after } };
              pending.delete(entry.occurrenceId);
            }
            if (pending.size) return invalid();
          } else if (change.kind === 'pin') {
            if (selected?.target.kind !== 'chapter' || !sameBookSource(selected.target.document, change.document))
              return invalid();
            placements = placements.map((entry) =>
              entry === selected ? { ...entry, target: { kind: 'chapter', document: change.document } } : entry,
            );
          } else {
            const entries: BookPlacement[] = [];
            if (change.kind === 'insert-chapters') {
              const { chapters } = change;
              if (
                !this.viewer ||
                !chapters.length ||
                chapters.length > chapterGroupLimit ||
                placements.length + chapters.length > structure.limits.maxPlacements
              )
                return invalid();
              const placed = new Set(
                book.placements.flatMap((p) =>
                  p.kind === 'chapter' && 'documentId' in p.target ? [p.target.documentId] : [],
                ),
              );
              for (const { title, document } of chapters) {
                if (
                  !('documentId' in document) ||
                  !hostedChapterFor(input.catalogueId, document) ||
                  placed.has(document.documentId)
                )
                  return invalid();
                placed.add(document.documentId);
                entries.push({
                  occurrenceId: await hostedOccurrenceId(
                    input.catalogueId,
                    input.idempotencyKey + '.' + entries.length,
                  ),
                  parentOccurrenceId: change.parentOccurrenceId,
                  title,
                  target: { kind: 'chapter', document },
                });
              }
            } else if (change.kind === 'insert') {
              entries.push({
                occurrenceId: await hostedOccurrenceId(input.catalogueId, input.idempotencyKey),
                parentOccurrenceId: change.parentOccurrenceId,
                title: change.title,
                target: change.target,
              });
            } else {
              entries.push({ ...selected!, parentOccurrenceId: change.parentOccurrenceId });
              placements = placements.filter((candidate) => candidate !== selected);
            }
            const siblings = placements.filter(
              (candidate) => candidate.parentOccurrenceId === change.parentOccurrenceId,
            );
            const before =
              change.beforeOccurrenceId === null
                ? null
                : siblings.find((candidate) => candidate.occurrenceId === change.beforeOccurrenceId);
            if (change.beforeOccurrenceId !== null && !before) return invalid();
            const index = before
              ? placements.indexOf(before)
              : siblings.length
                ? placements.indexOf(siblings[siblings.length - 1]!) + 1
                : placements.length;
            placements.splice(index, 0, ...entries);
          }
          const next = bookTocRows({ ...structure, placements });
          const originals = new Map(book.placements.map((item) => [item.occurrenceId, item]));
          const nativePlacements: HostedPlacement[] = [];
          for (const row of next) {
            const entry = row.placement;
            const address = {
              occurrenceId: entry.occurrenceId,
              parentId: entry.parentOccurrenceId,
              position: row.index,
              title: entry.title,
            };
            if (entry.target.kind === 'part') nativePlacements.push({ ...address, kind: 'part' });
            else {
              const original = originals.get(entry.occurrenceId);
              // A role belongs to this occurrence, even when a different
              // occurrence already uses the new exact document.
              const chapter = {
                ...address,
                kind: 'chapter' as const,
                ...(original?.kind === 'chapter' && original.chapterRole ? { chapterRole: original.chapterRole } : {}),
              };
              if (original?.kind === 'chapter' && sameBookDocument(original.target, entry.target.document)) {
                nativePlacements.push({ ...chapter, target: { ...original.target } });
                continue;
              }
              // A new save can already be in use elsewhere. Still check its
              // current head before the first submission of a reviewed update.
              const target = await this.target(entry.target.document, signal, change.kind === 'update-chapters');
              if (!target.ok) return target;
              if (original && (original.kind !== 'chapter' || !sameHostedSource(original.target, target.value)))
                return invalid();
              nativePlacements.push({ ...chapter, target: target.value });
            }
          }
          // Validate exact native addresses and bounds before retaining a command for replay.
          hostedBookStructure({ revision: book.revision, placements: nativePlacements });
          attempt = {
            signature,
            key: input.idempotencyKey,
            unresolved: false,
            command: {
              kind: 'revise',
              ...(change.kind === 'update-chapters' ? { reviewedLanguages: book.defaultLanguages ?? {} } : {}),
              catalogueId: input.catalogueId,
              body: { expectedRevisionId: input.expectedRevision, placements: nativePlacements },
            },
          };
        }
      }
      if (!this.current() || signal.aborted) return ended();
      const result = await this.execute(attempt, signal);
      return result.ok ? { ok: true, value: hostedBookStructure(result.value) } : result;
    });

  /** Local selection review is not a native review token. Content checks both heads atomically on publish. */
  publish = (input: HostedBookPublicationInput, signal: AbortSignal): Promise<StudioResult<HostedBook>> =>
    this.exclusive(signal, async () => {
      const signature = JSON.stringify(['publish', input]);
      const replay = this.replay(signature, input.idempotencyKey);
      if (!replay.ok) return replay;
      let attempt = replay.value;
      if (!attempt) {
        const book = this.book;
        const target = input.target;
        if (
          !book ||
          book.revision.catalogueId !== target.catalogueId ||
          book.revision.revisionId !== target.structureRevision
        )
          return stale();
        const { rows, byId } = bookTocIndex(hostedBookStructure(book));
        const ids = new Set<string>();
        const chapters = new Set<string>();
        if (input.withdrawal ? target.chapters.length !== 0 || !input.expectedPublicationId : !target.chapters.length)
          return invalid();
        for (const chapter of target.chapters) {
          const row = byId.get(chapter.occurrenceId);
          if (
            !row ||
            row.placement.target.kind !== 'chapter' ||
            chapters.has(chapter.occurrenceId) ||
            !sameBookDocument(row.placement.target.document, chapter.document)
          )
            return invalid();
          chapters.add(chapter.occurrenceId);
          ids.add(chapter.occurrenceId);
          row.ancestors.forEach((id) => ids.add(id));
        }
        if (target.gamebookEntryId && !chapters.has(target.gamebookEntryId)) return invalid();
        const native = new Map(book.placements.map((item) => [item.occurrenceId, item]));
        const reviewed = rows
          .filter((row) => ids.has(row.placement.occurrenceId))
          .map((row) => native.get(row.placement.occurrenceId)!);
        attempt = {
          signature,
          key: input.idempotencyKey,
          unresolved: false,
          command: {
            kind: 'publish',
            reviewed,
            catalogueId: target.catalogueId,
            body: {
              expectedRevisionId: target.structureRevision,
              expectedPublicationId: input.expectedPublicationId,
              ...(target.gamebookEntryId ? { gamebookEntryId: target.gamebookEntryId } : {}),
              occurrenceIds: reviewed.map((item) => item.occurrenceId),
            },
          },
        };
      }
      return this.execute(attempt, signal);
    });
}
