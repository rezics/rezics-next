import { canonicalLanguageKey } from '@rezics/definitions/language';
import { readWithin } from '../kernel/read-deadline';
import type { StudioResult } from './contract';
import {
  hostedChapterFor,
  sameHostedTarget,
  sameHostedViewer,
  type HostedDocumentTarget,
  type HostedDraftLanguageRequest,
  type HostedDraftLanguages,
  type HostedOwnedBook,
  type HostedOutlineWindowPage,
  type HostedOutlineWindowRequest,
  type HostedOwnerBook,
  type HostedOwnerViewer,
} from './hosted-contract';
import type { ManuscriptView } from './manuscript-document';
import {
  copyBytes,
  englishManuscriptFormat,
  exportSection,
  ExportStopped,
  manuscriptFile,
  selectManuscript,
  type BlockedChapter,
  type ExportIssue,
  type ExportOptions,
  type ManuscriptFormat,
  type ManuscriptTextKind,
} from './manuscript-export-text';

type DocumentRequest = HostedDocumentTarget | Pick<HostedDocumentTarget, 'catalogueId' | 'documentId' | 'revisionId'>;
type LanguageRequest = Pick<
  HostedDraftLanguageRequest,
  'expectedViewer' | 'catalogueId' | 'revisionId' | 'occurrenceId'
> & {
  query: { language: string };
};

/** Readers run under one current author. There is no way to ask for a latest chapter or a Post. */
export type ManuscriptExportReaders = {
  readOwn(viewer: HostedOwnerViewer, catalogueId: string, signal: AbortSignal): Promise<StudioResult<HostedOwnedBook>>;
  readOutline(input: HostedOutlineWindowRequest, signal: AbortSignal): Promise<StudioResult<HostedOutlineWindowPage>>;
  readLanguage(input: LanguageRequest, signal: AbortSignal): Promise<StudioResult<HostedDraftLanguages>>;
  readDocument(input: DocumentRequest, signal: AbortSignal): Promise<StudioResult<ManuscriptView>>;
};
export type ManuscriptPreview = ReturnType<typeof manuscriptFile>;

type OriginalBook = Extract<HostedOwnerBook, { threadId: null }>;
type Slot = HostedOutlineWindowPage['items'][number];
type Chapter = Extract<Slot, { kind: 'chapter'; availability: 'available' }>;
type Source = { part: string; depth: number } | { row: Chapter; number: number; depth: number } | BlockedChapter;
type PreparedRow = Exclude<Source, { row: Chapter }> | ReturnType<typeof exportSection>;
type ReviewedRow = Readonly<PreparedRow & { occurrenceId: string | null }>;
type Branch = { id: string | null; next: number; part: string | null; included: boolean };

export type CopyProgress = {
  phase: 'outline' | 'text' | 'verify';
  count: number;
  total?: number;
  chapter?: number;
  title?: string;
};

export type ManuscriptReview = Readonly<{
  title: string;
  outline: string;
  rows: readonly ReviewedRow[];
  chapters: number;
}>;

/** One visit, one immutable outline and one pending read. The cursor and next unread body
 * advance only after successful work. No local store or server job receives the copy. */
export class ManuscriptExportJob {
  private owner?: OriginalBook;
  private review?: ManuscriptReview;
  private file: ManuscriptPreview | undefined;
  private running = false;
  private stopped?: ExportIssue;
  private readonly viewer: HostedOwnerViewer;
  readonly options: ExportOptions;
  readonly format: ManuscriptFormat;
  private readonly plan: (Source & { occurrenceId: string })[] = [];
  private readonly parents: Branch[] = [{ id: null, next: 0, part: null, included: true }];
  private readonly seen = new Set<string>();
  private readonly emptyCursors = new Set<string>();
  private cursor: string | null = null;
  private outlined = false;
  private chapters = 0;
  private readonly rows: ReviewedRow[] = [];
  private bytes = 0;

  constructor(
    private readonly catalogueId: string,
    viewer: HostedOwnerViewer,
    options: ExportOptions,
    private readonly current: () => boolean,
    private readonly readers: ManuscriptExportReaders,
    format: ManuscriptFormat = englishManuscriptFormat,
  ) {
    this.viewer = Object.freeze({ ...viewer });
    if (!options) throw new ExportStopped('range');
    const { byline, language, range } = options;
    if (
      range !== null &&
      (!range ||
        !Number.isSafeInteger(range.first) ||
        !Number.isSafeInteger(range.last) ||
        range.first < 1 ||
        range.last < range.first)
    )
      throw new ExportStopped('range');
    if (language !== null && canonicalLanguageKey(language) !== language) throw new ExportStopped('translation');
    if (typeof byline !== 'string' || byline.length > 180 || /[\r\n\0]/u.test(byline) || !byline.isWellFormed())
      throw new ExportStopped('unsupported');
    this.options = Object.freeze({ byline: byline.trim(), language, range: range && Object.freeze({ ...range }) });
    this.format = Object.freeze({ ...format });
  }

  private checkCurrent() {
    try {
      if (this.current() !== true) this.stopped = 'denied';
    } catch {
      this.stopped = 'denied';
    }
    if (this.stopped) throw new ExportStopped(this.stopped);
  }

  private async run<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
    if (this.running) throw new ExportStopped('unavailable');
    this.running = true;
    try {
      this.checkCurrent();
      signal.throwIfAborted();
      const result = await operation();
      this.checkCurrent();
      signal.throwIfAborted();
      return result;
    } catch (error) {
      const issue = error instanceof ExportStopped ? error.issue : 'unavailable';
      if (issue !== 'unavailable') this.stopped = issue;
      throw new ExportStopped(issue);
    } finally {
      this.running = false;
    }
  }

  private async read<T>(
    signal: AbortSignal,
    request: (signal: AbortSignal) => Promise<StudioResult<T>>,
    missing: 'missing' | 'translation' | 'denied' = 'missing',
  ): Promise<T> {
    this.checkCurrent();
    const result = await readWithin(request, signal, 20_000);
    signal.throwIfAborted();
    this.checkCurrent();
    if (result.ok) return result.value;
    const { kind, notFound } = result.error;
    if (kind === 'denied' || kind === 'withdrawn') throw new ExportStopped('denied');
    if (kind === 'stale' || kind === 'invalid') throw new ExportStopped('stale');
    throw new ExportStopped(notFound ? missing : 'unavailable');
  }

  private async verify(signal: AbortSignal) {
    const { viewer } = this;
    const owner = await this.read(
      signal,
      (request) => this.readers.readOwn(viewer, this.catalogueId, request),
      'denied',
    );
    const { item, viewer: observed } = owner;
    if (!sameHostedViewer(observed, viewer) || item.catalogueId !== this.catalogueId || item.threadId !== null)
      throw new ExportStopped('denied');
    const book = this.owner;
    if (
      book &&
      (item.headRevisionId !== book.headRevisionId ||
        item.documentRevisionId !== book.documentRevisionId ||
        item.title !== book.title)
    )
      throw new ExportStopped('stale');
    this.owner = item;
    return item;
  }

  private include(id: string, source: Source) {
    if (this.plan.length >= 8192) throw new ExportStopped('limit');
    this.seen.add(id);
    this.plan.push({ ...source, occurrenceId: id });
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
      this.readers.readOutline({ revision, cursor: this.cursor }, request),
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
    const { viewer: expectedViewer, format } = this;
    const { catalogueId } = this;
    const { language } = this.options;
    let row = source;
    if (language && source.selectedLanguage !== language) {
      const data = {
        catalogueId,
        expectedViewer,
        revisionId: book.headRevisionId,
        occurrenceId: source.occurrenceId,
        query: { language },
      };
      const result = await this.read(signal, (signal) => this.readers.readLanguage(data, signal), 'translation');
      if (!('occurrence' in result)) throw new ExportStopped('stale');
      row = result.occurrence;
      if (
        result.revisionId !== book.headRevisionId ||
        result.catalogueId !== catalogueId ||
        row.occurrenceId !== source.occurrenceId ||
        row.position !== source.position ||
        row.parentId !== source.parentId
      )
        throw new ExportStopped('stale');
      if (row.selectedLanguage !== language) throw new ExportStopped('translation');
    }
    const { target } = row;
    if (!('documentId' in target)) throw new ExportStopped('post');
    if (!hostedChapterFor(catalogueId, target)) throw new ExportStopped('stale');
    const view = await this.read(signal, (request) => this.readers.readDocument(target, request));
    if (view.authorId !== expectedViewer.accountId) throw new ExportStopped('denied');
    if (!sameHostedTarget(view, target)) throw new ExportStopped('stale');
    return exportSection(view, row.title, number, depth, row.selectedLanguage ?? null, format);
  }

  private append(row: PreparedRow, occurrenceId: string | null) {
    const content = 'part' in row ? row.part : 'issue' in row ? row.title : row.text;
    this.bytes += new TextEncoder().encode(content).byteLength;
    if (this.bytes > copyBytes) throw new ExportStopped('limit');
    this.rows.push(Object.freeze({ ...row, occurrenceId }));
  }

  /** Yield to an explicit continuation even for an indefinitely sparse outline. */
  prepare(signal: AbortSignal, update: (status: CopyProgress) => void = () => {}): Promise<ManuscriptReview | null> {
    return this.run(signal, () => this.advance(signal, update));
  }

  private async advance(signal: AbortSignal, update: (status: CopyProgress) => void): Promise<ManuscriptReview | null> {
    const { viewer: expectedViewer, format } = this;
    const book = await this.verify(signal);
    if (this.review) return this.review;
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
        this.readers.readDocument({ catalogueId, documentId: catalogueId, revisionId }, request),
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
      this.append(exportSection(view, title, 0, 0, typeof language === 'string' ? language : null, format), null);
    }
    while (this.rows.length <= this.plan.length) {
      const source = this.plan[this.rows.length - 1]!;
      if (!('row' in source)) {
        this.append(source, source.occurrenceId);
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
        this.append(await this.chapter(book, row, number, source.depth, signal), source.occurrenceId);
      } catch (error) {
        // A known format or language conflict can be explicitly excluded. A failed read,
        // lost admission or changed identity still stops the entire operation.
        if (!(error instanceof ExportStopped)) throw error;
        const { issue } = error;
        if (issue !== 'post' && issue !== 'translation' && issue !== 'unsupported') throw error;
        this.append({ number, title: row.title, issue }, row.occurrenceId);
      }
    }

    update({ phase: 'verify', count: chapters });
    await this.verify(signal);
    this.review = Object.freeze({ title, outline, chapters, rows: Object.freeze(this.rows) });
    return this.review;
  }

  /** Compile only from this job's completed, immutable review. Earlier previews expire. */
  preview(
    excluded: ReadonlySet<number>,
    order?: readonly number[],
    kind: ManuscriptTextKind = 'manuscript',
  ): ManuscriptPreview {
    this.checkCurrent();
    if (this.running || !this.review) throw new ExportStopped('unavailable');
    this.file = undefined;
    const { title, outline, chapters, rows } = this.review;
    const first = this.options.range?.first ?? 1;
    for (const number of excluded) {
      if (!Number.isSafeInteger(number) || number < first || number - first >= chapters)
        throw new ExportStopped('range');
    }
    this.file = manuscriptFile(
      selectManuscript(rows, excluded, order),
      title,
      outline,
      this.options,
      this.format,
      kind,
    );
    return this.file;
  }

  /** No write or transfer. Authorize just the file whose immutable preview the host approved. */
  deliver(preview: ManuscriptPreview, signal: AbortSignal) {
    return this.run(signal, async () => {
      if (!this.file || this.file !== preview) throw new ExportStopped('stale');
      await this.verify(signal);
      return {
        filename: preview.filename,
        blob: preview.blob,
        get text() {
          return preview.pages.join('');
        },
      };
    });
  }
}
