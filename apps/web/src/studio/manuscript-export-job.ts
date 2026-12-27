import { readWithin } from '../kernel/read-deadline';
import type { StudioResult } from './contract';
import { hostedBookNative, hostedOutlineWindowNative, readHostedDraftLanguages } from './hosted-actions';
import { readPointVersion } from './hosted-draft-point-version';
import {
  type HostedOwnedBook,
  sameHostedViewer,
  type HostedOutlineWindowPage,
  type HostedOwnerBook,
} from './hosted-contract';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import {
  copyBytes,
  exportSection,
  ExportStopped,
  type BlockedChapter,
  type ExportOptions,
  type ReviewRow,
} from './manuscript-export-text';

type OriginalBook = Extract<HostedOwnerBook, { threadId: null }>;
type Slot = HostedOutlineWindowPage['items'][number];
type Chapter = Extract<Slot, { kind: 'chapter'; availability: 'available' }>;
type Source = { part: string; depth: number } | { row: Chapter; number: number; depth: number } | BlockedChapter;
type Branch = { id: string | null; next: number; part: string | null; included: boolean };

export type CopyProgress = {
  phase: 'outline' | 'text' | 'verify';
  count: number;
  total?: number;
  chapter?: number;
  title?: string;
};

export type ManuscriptReview = {
  title: string;
  outline: string;
  rows: ReviewRow[];
  chapters: number;
};

/** One visit, one immutable outline and one pending read. The cursor and next unread body
 * advance only after successful work. No local store or server job receives the copy. */
export class ManuscriptExportJob {
  private owner?: HostedOwnedBook;
  private readonly plan: Source[] = [];
  private readonly parents: Branch[] = [{ id: null, next: 0, part: null, included: true }];
  private readonly seen = new Set<string>();
  private readonly emptyCursors = new Set<string>();
  private cursor: string | null = null;
  private outlined = false;
  private chapters = 0;
  private readonly rows: ReviewRow[] = [];
  private bytes = 0;

  constructor(
    private readonly catalogueId: string,
    private readonly binding: Pick<ManuscriptBinding, 'locale' | 'viewer'>,
    readonly options: ExportOptions,
    private readonly current: () => boolean,
  ) {}

  private async read<T>(
    signal: AbortSignal,
    request: (signal: AbortSignal) => Promise<StudioResult<T>>,
    missing: 'missing' | 'translation' | 'denied' = 'missing',
  ): Promise<T> {
    if (!this.current()) throw new ExportStopped('denied');
    const result = await readWithin(request, signal, 20_000);
    signal.throwIfAborted();
    if (!this.current()) throw new ExportStopped('denied');
    if (result.ok) return result.value;
    const { kind, notFound } = result.error;
    if (kind === 'denied' || kind === 'withdrawn') throw new ExportStopped('denied');
    if (kind === 'stale' || kind === 'invalid') throw new ExportStopped('stale');
    throw new ExportStopped(notFound ? missing : 'unavailable');
  }

  async verify(signal: AbortSignal) {
    const { viewer } = this.binding;
    const owner = await this.read(
      signal,
      (request) => hostedBookNative.readOwn(viewer.accountId, this.catalogueId, request, viewer),
      'denied',
    );
    const { item, viewer: observed } = owner;
    if (!sameHostedViewer(observed, viewer) || item.catalogueId !== this.catalogueId || item.threadId !== null)
      throw new ExportStopped('denied');
    const book = this.owner?.item;
    if (
      book?.threadId === null &&
      (item.headRevisionId !== book.headRevisionId ||
        item.documentRevisionId !== book.documentRevisionId ||
        item.title !== book.title)
    )
      throw new ExportStopped('stale');
    this.owner = owner;
    return item;
  }

  private include(id: string, source: Source) {
    if (this.plan.length >= 8192) throw new ExportStopped('limit');
    this.seen.add(id);
    this.plan.push(source);
  }

  /** The native preorder includes withheld slots. Never renumber around one or
   * guess a parent from its title. A range carries its containing parts. */
  private place(slot: Slot) {
    const { range } = this.options;
    while (this.parents.length > 1 && this.parents.at(-1)!.id !== slot.parentId) this.parents.pop();
    const parent = this.parents.at(-1)!;
    if (
      parent.id !== slot.parentId ||
      parent.next !== slot.position ||
      this.parents.length > 16 ||
      this.seen.has(slot.occurrenceId) ||
      this.parents.some((branch) => branch.id === slot.occurrenceId)
    )
      throw new ExportStopped('stale');
    parent.next++;
    if (slot.kind === 'part') {
      const part = slot.availability === 'available' ? slot.title : null;
      if (!range) {
        if (!part?.trim()) throw new ExportStopped('missing');
        this.include(slot.occurrenceId, { part, depth: this.parents.length - 1 });
      }
      this.parents.push({ id: slot.occurrenceId, next: 0, part, included: !range });
      return;
    }

    const number = ++this.chapters;
    if (range && number < range.first) return;
    for (const [index, branch] of this.parents.entries()) {
      if (branch.included) continue;
      if (!branch.id || !branch.part?.trim()) throw new ExportStopped('missing');
      this.include(branch.id, { part: branch.part, depth: index - 1 });
      branch.included = true;
    }
    if (slot.availability !== 'available') this.include(slot.occurrenceId, { number, title: '', issue: 'missing' });
    else if (!this.options.language && 'postId' in slot.target)
      this.include(slot.occurrenceId, { number, title: slot.title, issue: 'post' });
    else this.include(slot.occurrenceId, { row: slot, number, depth: this.parents.length - 1 });
    if (range?.last === number) this.outlined = true;
  }

  private async page(book: OriginalBook, signal: AbortSignal) {
    const revision = {
      kind: 'structure' as const,
      catalogueId: this.catalogueId,
      revisionId: book.headRevisionId,
      sourceRevisionId: null,
    };
    const page = await this.read(signal, (request) =>
      hostedOutlineWindowNative.readOutlineWindow({ revision, cursor: this.cursor }, request),
    );
    if (
      page.revisionId !== revision.revisionId ||
      page.catalogueId !== revision.catalogueId ||
      page.kind !== 'structure' ||
      page.sourceRevisionId !== null ||
      (page.nextCursor && (this.cursor === page.nextCursor || this.emptyCursors.has(page.nextCursor)))
    )
      throw new ExportStopped('stale');
    for (const slot of page.items) {
      this.place(slot);
      if (this.outlined) return;
    }
    this.cursor = page.nextCursor;
    if (this.cursor) {
      if (page.items.length) this.emptyCursors.clear();
      else this.emptyCursors.add(this.cursor);
    } else if (this.options.range) throw new ExportStopped('range');
    else this.outlined = true;
  }

  private async chapter(book: OriginalBook, source: Chapter, number: number, depth: number, signal: AbortSignal) {
    const { locale, viewer: expectedViewer } = this.binding;
    const { catalogueId } = this;
    const { language } = this.options;
    let row = source;
    if (language && source.selectedLanguage !== language) {
      const data = {
        locale,
        catalogueId,
        expectedViewer,
        revisionId: book.headRevisionId,
        occurrenceId: source.occurrenceId,
        query: { language },
      };
      const result = await this.read(signal, (signal) => readHostedDraftLanguages({ data, signal }), 'translation');
      if (!('occurrence' in result) || result.occurrence.selectedLanguage !== language)
        throw new ExportStopped('translation');
      row = result.occurrence;
      if (
        result.revisionId !== book.headRevisionId ||
        result.catalogueId !== catalogueId ||
        row.occurrenceId !== source.occurrenceId ||
        row.position !== source.position ||
        row.parentId !== source.parentId
      )
        throw new ExportStopped('stale');
    }
    const { target } = row;
    if (!('documentId' in target)) throw new ExportStopped('post');
    const version = await this.read(signal, (request) =>
      readPointVersion({ owner: this.owner!, locale, manuscripts: manuscriptNative }, target, undefined, request),
    );
    if (!('view' in version)) throw new ExportStopped('missing');
    const { view } = version;
    return exportSection(view, row.title, number, depth, row.selectedLanguage ?? null, locale);
  }

  private append(row: ReviewRow) {
    const content = 'part' in row ? row.part : 'issue' in row ? row.title : row.text;
    this.bytes += new TextEncoder().encode(content).byteLength;
    if (this.bytes > copyBytes) throw new ExportStopped('limit');
    this.rows.push(row);
  }

  /** Yield to an explicit continuation even for an indefinitely sparse outline. */
  async prepare(signal: AbortSignal, update: (status: CopyProgress) => void): Promise<ManuscriptReview | null> {
    const { locale, viewer: expectedViewer } = this.binding;
    const book = await this.verify(signal);
    const { catalogueId, headRevisionId: outline, documentRevisionId: revisionId, title } = book;
    let steps = 200;
    while (!this.outlined) {
      update({ phase: 'outline', count: this.chapters });
      if (steps-- === 0) {
        this.emptyCursors.clear();
        return null;
      }
      await this.page(book, signal);
    }

    const chapters = this.chapters - (this.options.range?.first ?? 1) + 1;
    if (!this.rows.length) {
      update({ phase: 'text', count: 0, total: chapters });
      const view = await this.read(signal, (request) =>
        manuscriptNative.readDocument(
          { locale, expectedViewer, catalogueId, documentId: catalogueId, revisionId },
          request,
        ),
      );
      if (
        view.authorId !== expectedViewer.accountId ||
        view.catalogueId !== catalogueId ||
        view.documentId !== catalogueId ||
        view.headRevisionId !== revisionId ||
        view.revisionId !== revisionId ||
        view.title !== title
      )
        throw new ExportStopped('stale');
      const language = view.body.doc.attrs?.lang;
      this.append(exportSection(view, title, 0, 0, typeof language === 'string' ? language : null, locale));
    }
    while (this.rows.length <= this.plan.length) {
      const source = this.plan[this.rows.length - 1]!;
      if (!('row' in source)) {
        this.append(source);
        continue;
      }
      const { number, row } = source;
      update({
        phase: 'text',
        count: number - (this.options.range?.first ?? 1),
        total: chapters,
        chapter: number,
        title: row.title,
      });
      if (steps-- === 0) return null;
      try {
        this.append(await this.chapter(book, row, number, source.depth, signal));
      } catch (error) {
        // A known format or language conflict can be explicitly excluded. A failed read,
        // lost admission or changed identity still stops the entire operation.
        if (!(error instanceof ExportStopped)) throw error;
        const { issue } = error;
        if (issue !== 'post' && issue !== 'translation' && issue !== 'unsupported') throw error;
        this.append({ number, title: row.title, issue });
      }
    }

    update({ phase: 'verify', count: chapters });
    await this.verify(signal);
    return {
      title,
      outline,
      chapters,
      rows: this.rows,
    };
  }
}
