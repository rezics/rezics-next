import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { documentText } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import type { ManuscriptItem } from './manuscript-contract';
import { manuscriptCopy } from './manuscript-editor-copy';
import { validManuscriptTitle } from './manuscript-editor-visit';
import { addChapter, draftDocuments, inspectDraft, type AddResult } from './narrata-add-chapter';
import { authorCopy } from './narrata-author-copy';
import { choiceCopy } from './narrata-choice-copy';
import { PageActions, TitleRow, useTitlePages } from './narrata-book-picker';
import type { ChoiceHost } from './narrata-choice-view';
import { useTrialOutlineChanged } from './narrata-trial-entry';

function DraftList({ host, choose }: { host: ChoiceHost; choose: (item: ManuscriptItem) => void }) {
  const { locale, viewer, source } = host;
  const copy = authorCopy[locale];
  const read = useMemo(
    () => async (cursor: string | null, signal: AbortSignal) => {
      if (!host.current() || !viewer) throw new Error('Visit ended');
      const result = await draftDocuments(
        { catalogueId: source.outline.catalogueId, expectedViewer: viewer, locale },
        cursor,
        signal,
      );
      if (!host.current()) throw new Error('Visit ended');
      return result;
    },
    [viewer, host, locale, source],
  );
  const pages = useTitlePages(read);
  const [query, search] = useState('');
  const match = (item: ManuscriptItem) =>
    item.title.toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale));
  const items = pages.items.filter(match);
  return (
    <div className="grid min-w-0 gap-1">
      <Input
        type="search"
        aria-label={copy.chooseDraft}
        placeholder={copy.chooseDraft}
        value={query}
        onChange={(event) => {
          pages.cancelSearch();
          search(event.target.value);
        }}
      />
      <div className="grid max-h-48 min-w-0 divide-y overflow-y-auto">
        {items.map((item) => (
          <TitleRow
            key={item.documentId}
            label={item.title}
            detail={new Date(item.updatedAt).toLocaleString(locale)}
            onClick={() => choose(item)}
          />
        ))}
      </div>
      {!items.length && !pages.pending && !pages.error ? (
        <p role="status">
          {pages.items.length
            ? choiceCopy[locale].noResults
            : pages.cursor || pages.more
              ? m.own_drafts_empty_page({}, { locale })
              : m.own_drafts_empty({}, { locale })}
        </p>
      ) : null}
      <PageActions
        pages={pages}
        locale={locale}
        more={query.trim() ? copy.search : copy.chooseDraft}
        {...(query.trim() ? { match } : {})}
      />
    </div>
  );
}

export function NewDestination({
  host,
  pending,
  busy,
  cancel,
  added,
  existing,
}: {
  host: ChoiceHost;
  existing: boolean;
  pending: boolean;
  busy: (value: boolean) => void;
  cancel: () => void;
  added: (value: { revisionId: string; occurrenceId: string; title: string }) => void;
}) {
  const { locale, viewer, csrfToken, source } = host;
  const words = authorCopy[locale];
  const copy = manuscriptCopy[locale];
  const [draft, choose] = useState<ManuscriptItem>();
  const [preview, show] = useState<string>();
  const back = useRef<HTMLButtonElement>(null);
  const [title, name] = useState('');
  const [prose, write] = useState('');
  const [issue, fail] = useState<Extract<AddResult, string>>();
  const request = useRef<AbortController | null>(null);
  const command = useRef<ReturnType<typeof addChapter> | null>(null);
  const notify = useTrialOutlineChanged();
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (draft) back.current?.focus();
  }, [draft]);
  if (!viewer || !csrfToken) return null;
  const valid = validManuscriptTitle(title) && (existing ? !!draft && preview !== undefined : !!prose.trim());
  const frozen = pending || (!!issue && issue !== 'unavailable');
  async function select(item?: ManuscriptItem) {
    request.current?.abort();
    choose(item);
    show(undefined);
    fail(undefined);
    if (!item || !viewer || !host.current()) return;
    name(item.title);
    const controller = new AbortController();
    request.current = controller;
    const view = await inspectDraft(
      { catalogueId: source.outline.catalogueId, expectedViewer: viewer, locale },
      item,
      controller.signal,
    ).catch(() => 'unavailable' as const);
    if (controller.signal.aborted || !host.current()) return;
    if (typeof view === 'string') fail(view);
    else show(documentText(view.body));
  }
  async function submit() {
    if (!viewer || !csrfToken || !valid || pending || !host.current() || !host.body()) return;
    const { catalogueId, revision: expectedRevisionId } = source.outline;
    const controller = new AbortController();
    request.current = controller;
    const current = () => host.current() && source.outline.revision === expectedRevisionId;
    try {
      command.current ??= addChapter({
        catalogueId,
        expectedRevisionId,
        csrfToken,
        locale,
        expectedViewer: viewer,
        current,
        title: title.trim(),
        ...(draft ? { manuscript: draft } : { prose: prose.trim() }),
      });
    } catch {
      fail('unavailable');
      return;
    }
    busy(true);
    fail(undefined);
    const result = await command.current(controller.signal);
    if (controller.signal.aborted) return;
    busy(false);
    if (typeof result === 'string') {
      if (result !== 'retry') command.current = null;
      fail(result);
      return;
    }
    if (!current() || host.acceptAppend?.(expectedRevisionId, result.revisionId) === false) {
      fail('stale');
      return;
    }
    added(result);
    notify(result.revisionId);
  }
  return (
    <div
      className="grid min-w-0 gap-2 border-y py-2"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.nativeEvent.isComposing) e.preventDefault();
      }}
    >
      <span className="font-medium">{existing ? words.draft : words.create}</span>
      <p className="text-muted-foreground">{existing ? words.separate : words.newHelp}</p>
      {existing && !draft ? (
        <DraftList host={host} choose={select} />
      ) : (
        <>
          {draft ? (
            <>
              <Button
                type="button"
                variant="link"
                className="ui-control h-auto justify-self-start px-0 whitespace-normal wrap-anywhere"
                ref={back}
                disabled={frozen && preview !== undefined}
                onClick={() => void select()}
              >
                <ArrowLeft aria-hidden />
                {draft.title}
              </Button>
              {preview !== undefined ? (
                <section
                  aria-label={m.studio_workspace_preview_region({}, { locale })}
                  tabIndex={0}
                  className="max-h-32 overflow-y-auto whitespace-pre-wrap text-muted-foreground wrap-anywhere"
                >
                  {preview || m.studio_book_history_version_value({ revision: draft.revisionId }, { locale })}
                </section>
              ) : !issue ? (
                <p role="status">{m.studio_draft_point_loading({}, { locale })}</p>
              ) : null}
            </>
          ) : null}
          <label className="grid min-w-0 gap-1">
            {m.studio_book_placement_title({}, { locale })}
            <Input
              lang={host.language}
              maxLength={512}
              disabled={frozen}
              value={title}
              onChange={(e) => name(e.target.value)}
            />
          </label>
          {title && !validManuscriptTitle(title) ? <p role="alert">{copy.titleLimit}</p> : null}
          {!existing ? (
            <label className="grid min-w-0 gap-1">
              {words.body}
              <Textarea
                className="max-h-56 min-h-20"
                lang={host.language}
                disabled={frozen}
                value={prose}
                onChange={(e) => write(e.target.value)}
              />
            </label>
          ) : null}
        </>
      )}
      {issue ? <p role="alert">{issue === 'stale' ? copy.stale : words[issue]}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={!valid || (frozen && issue !== 'retry')}
          onClick={submit}
        >
          {pending ? copy.confirming : issue === 'retry' ? m.own_drafts_retry({}, { locale }) : words.addChapter}
        </Button>
        <Button type="button" variant="ghost" className="ui-control" disabled={pending} onClick={cancel}>
          {m.editor_cancel({}, { locale })}
        </Button>
      </div>
    </div>
  );
}
