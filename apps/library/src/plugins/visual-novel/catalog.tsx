import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from '../../renderer/identifier';
import type {
  Instance,
  VisualNovelCatalogDesktopApi,
  VisualNovelCatalogDetails,
  VisualNovelCatalogEntry,
  VisualNovelCatalogPage,
} from '@rezics/launcher-contract';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Search } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';
import { ConfirmAction } from '../../renderer/confirm-action';
import { useConnection } from '../../renderer/launcher-mode';
import { CoverEditor, GameArt } from '../../renderer/library/shelf/library-covers';

type Details = VisualNovelCatalogDetails;
type Props = { api: VisualNovelCatalogDesktopApi; instance: Instance };
const empty: Details = { title: '', originalTitle: '', developer: '', released: '', vndbId: '', developerIds: '' };
const fields = [
  ['title', 'Catalog title', 300, 'Required'],
  ['originalTitle', 'Original title', 300, 'Original script'],
  ['developer', 'Developer', 600, 'Studio or creator'],
  ['released', 'Release date', 10, 'YYYY, YYYY-MM, YYYY-MM-DD or TBA'],
  ['vndbId', 'VNDB ID', 13, 'v17'],
  ['developerIds', 'VNDB developer IDs', 480, 'p1, p2'],
] as const;

function Review({
  match,
  draft,
  apply,
  cancel,
}: {
  match: Details;
  draft: Details;
  apply: (details: Details) => void;
  cancel: () => void;
}) {
  const [selected, setSelected] = useState(
    () => new Set(fields.map(([key]) => key).filter((key) => !draft[key] && match[key])),
  );
  return (
    <div className="grid gap-3">
      <h3>Review {match.title}</h3>
      <p className="muted">Choose which fields to copy into the draft. Existing values are unchecked.</p>
      {fields.map(
        ([key, label]) =>
          match[key] && (
            <label key={key} className="flex cursor-pointer items-start gap-3 text-sm wrap-anywhere">
              <Checkbox
                checked={selected.has(key)}
                disabled={draft[key] === match[key]}
                onCheckedChange={(checked) => {
                  const next = new Set(selected);
                  if (checked) next.add(key);
                  else next.delete(key);
                  setSelected(next);
                }}
              />
              <span>
                <strong>{label}</strong> · {match[key]}
                {draft[key] && (
                  <span className="muted block">
                    {draft[key] === match[key] ? 'Already in draft' : 'Replaces “' + draft[key] + '”'}
                  </span>
                )}
              </span>
            </label>
          ),
      )}
      <div className="actions">
        <Button
          type="button"
          size="sm"
          disabled={!selected.size}
          onClick={() => {
            const next = { ...draft };
            for (const key of selected) next[key] = match[key];
            apply(next);
          }}
        >
          Copy selected fields
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={cancel}>
          Back to matches
        </Button>
      </div>
    </div>
  );
}

function Lookup({
  api,
  draft,
  apply,
  disabled,
}: {
  api: VisualNovelCatalogDesktopApi;
  draft: Details;
  apply: (value: Details) => void;
  disabled: boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<VisualNovelCatalogPage & { number: number }>();
  const matches = page?.matches;
  const paged = page && (page.number > 1 || page.more);
  const input = useRef<HTMLInputElement>(null);
  const firstResult = useRef<HTMLDivElement>(null);
  const review = useRef<HTMLDivElement>(null);
  const returning = useRef<string | null>(null);
  const restoreFocus = useRef(false);
  const [match, setMatch] = useState<Details>();
  const titles = identityPeers(
    matches ?? [],
    (row) => row.vndbId,
    (row) => [row.title],
  );
  const peers = identityPeers(
    matches ?? [],
    (row) => row.vndbId,
    (row) => [row.title, row.originalTitle !== row.title && row.originalTitle, row.developer, row.released],
  );
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const request = useRef<string | null>(null);
  useLoadingFeedback(pending, 'activity');
  const cancel = useCallback(() => {
    const key = request.current;
    request.current = null;
    if (key) void api.cancelVisualNovelCatalogSearch(key).catch(() => {});
  }, [api]);
  useEffect(() => cancel, [cancel]);
  useLayoutEffect(() => {
    if (match) review.current?.focus();
    else if (!pending && restoreFocus.current) {
      restoreFocus.current = false;
      input.current?.focus();
      firstResult.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }, [match, page, pending]);

  async function search(number = 1) {
    if (request.current || disabled || !query.trim()) return;
    const key = crypto.randomUUID();
    request.current = key;
    restoreFocus.current = true;
    setPending(true);
    setError(undefined);
    setMatch(undefined);
    try {
      const results = await api.searchVisualNovelCatalog(query.trim(), key, number);
      if (request.current === key) setPage({ ...results, number });
    } catch (reason) {
      if (request.current === key) setError(reason instanceof Error ? reason.message : 'Could not reach VNDB.');
    } finally {
      if (request.current === key) {
        request.current = null;
        setPending(false);
      }
    }
  }

  return (
    <fieldset className="grid min-w-0 gap-3 border-y border-border py-4" disabled={disabled}>
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <FieldLabel htmlFor={id}>Find a title on VNDB</FieldLabel>
        <div className="actions">
          <Input
            ref={input}
            type="search"
            id={id}
            name="catalogQuery"
            placeholder="Title or VNDB ID"
            maxLength={120}
            className="min-w-0 flex-1 basis-48"
            value={query}
            disabled={pending}
            onKeyDown={(event) => {
              if (!page || match || event.nativeEvent.isComposing) return;
              if (event.key === 'PageDown' && page.more) {
                event.preventDefault();
                void search(page.number + 1);
              } else if (event.key === 'PageUp' && page.number > 1) {
                event.preventDefault();
                void search(page.number - 1);
              }
            }}
            onChange={(event) => {
              setQuery(event.target.value);
              setMatch(undefined);
              setPage(undefined);
              setError(undefined);
            }}
          />
          {pending ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                cancel();
                setPending(false);
              }}
            >
              Cancel search
            </Button>
          ) : (
            <Button type="submit" variant="outline" disabled={!query.trim()}>
              <Search aria-hidden="true" />
              Search VNDB
            </Button>
          )}
        </div>
        <p className="muted">Search sends this query and the requested page to VNDB. For non-commercial use.</p>
      </form>
      <Failure error={error} />
      {paged && !match && (
        <nav className="actions" aria-label="VNDB results">
          <span className="muted" role="status">
            Page {page.number}
          </span>
          {page.number > 1 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => void search(page.number - 1)}
            >
              Previous page
            </Button>
          )}
          {page.more && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => void search(page.number + 1)}
            >
              Next page
            </Button>
          )}
        </nav>
      )}
      {matches?.length === 0 && (
        <div ref={firstResult} role="status" className="muted scroll-mb-3">
          {paged ? 'No matches on this page.' : 'No matches. Try the original title or enter details below.'}
        </div>
      )}
      {match ? (
        <div ref={review} tabIndex={-1} role="group" aria-label={'Review ' + match.title + ' ' + match.vndbId}>
          <Review
            key={JSON.stringify(draft)}
            match={match}
            draft={draft}
            cancel={() => {
              returning.current = match.vndbId;
              setMatch(undefined);
            }}
            apply={(next) => {
              apply(next);
              setMatch(undefined);
              setPage(undefined);
              input.current?.focus();
            }}
          />
        </div>
      ) : (
        matches?.map((item, index) => (
          <div key={item.vndbId} className="row-content scroll-mb-3" ref={index === 0 ? firstResult : undefined}>
            <div className="row-text">
              <strong>
                {item.title}{' '}
                {(paged || peers.has(item.vndbId)) && (
                  <Identifier value={item.vndbId} peers={peers.get(item.vndbId)} label="VNDB title" />
                )}
              </strong>
              <span className="muted">
                {[item.originalTitle !== item.title && item.originalTitle, item.developer, item.released]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
            <Button
              ref={(button) => {
                if (button && returning.current === item.vndbId) {
                  returning.current = null;
                  button.focus();
                }
              }}
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              aria-label={
                'Review ' +
                (titles.has(item.vndbId)
                  ? [item.title, item.originalTitle !== item.title && item.originalTitle, item.developer, item.released]
                      .filter(Boolean)
                      .join(' · ')
                  : item.title) +
                (paged || peers.has(item.vndbId) ? ' ' + shortenIdentifier(item.vndbId, peers.get(item.vndbId)) : '')
              }
              onClick={() => setMatch(item)}
            >
              Review
            </Button>
          </div>
        ))
      )}
    </fieldset>
  );
}

function Editor({
  api,
  instance,
  entry,
  accept,
  reload,
}: Props & {
  entry: VisualNovelCatalogEntry;
  accept: (value: VisualNovelCatalogEntry) => void;
  reload: () => void;
}) {
  const id = useId();
  const online = useConnection();
  const action = useAction();
  const [draft, setDraft] = useState(entry.details ?? empty);
  const [message, setMessage] = useState('');
  const dirty = fields.some(([key]) => draft[key] !== (entry.details ?? empty)[key]);
  function edit(next: Details) {
    setMessage('');
    setDraft(next);
  }
  function catalogFields(references: boolean) {
    return (
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
        {fields
          .filter(([key]) => (key === 'vndbId' || key === 'developerIds') === references)
          .map(([key, label, length, placeholder]) => (
            <Field key={key} className="min-w-0 gap-1">
              <FieldLabel htmlFor={id + key}>{label}</FieldLabel>
              <Input
                id={id + key}
                name={key}
                value={draft[key]}
                required={key === 'title'}
                maxLength={length}
                placeholder={placeholder}
                disabled={action.pending}
                onChange={(event) => edit({ ...draft, [key]: event.target.value })}
              />
            </Field>
          ))}
      </div>
    );
  }
  async function save(value: Details | null) {
    const saved = await api.saveVisualNovelCatalog(instance.id, value, entry.revision);
    accept(saved);
    setDraft(saved.details ?? empty);
    setMessage(saved.details ? 'Catalog details saved on this device.' : 'Catalog details cleared.');
  }
  return (
    <>
      {online ? (
        <Lookup
          api={api}
          draft={draft}
          disabled={action.pending}
          apply={(next) => {
            edit(next);
            setMessage('Review your draft and save to keep these changes.');
          }}
        />
      ) : (
        <p className="muted">Offline · You can edit all catalog fields without a connection.</p>
      )}
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty && draft.title.trim()) void action.run(() => save(draft));
        }}
      >
        {catalogFields(false)}
        <NativeDisclosure label="VNDB references">
          <p className="muted mb-3">
            A VNDB search can fill these from the title and its developer. You can also edit exact references offline.
          </p>
          {catalogFields(true)}
        </NativeDisclosure>
        <div className="actions">
          <Button type="submit" disabled={!dirty || !draft.title.trim() || action.pending}>
            Save catalog details
          </Button>
          {dirty && (
            <Button
              type="button"
              variant="ghost"
              disabled={action.pending}
              onClick={() => edit(entry.details ?? empty)}
            >
              Discard draft
            </Button>
          )}
          {entry.details && (
            <ConfirmAction
              label="Clear catalog details"
              title="Clear this catalog entry?"
              destructive
              description="This removes only the saved catalog fields. Your game, cover, saves and REZICS link stay in place."
              disabled={action.pending || dirty}
              confirm={() => save(null)}
            />
          )}
        </div>
        {message && (
          <p role="status" className="muted">
            {message}
          </p>
        )}
        <Failure error={action.error} />
        {action.error && (
          <Button type="button" variant="outline" className="self-start" onClick={reload}>
            Discard draft and reload
          </Button>
        )}
      </form>
    </>
  );
}

export function VisualNovelCatalogPanel({ api, instance }: Props) {
  const id = useId();
  const entry = useRemote(useCallback(() => api.readVisualNovelCatalog(instance.id), [api, instance.id]));
  return (
    <section aria-labelledby={id} className="stack max-w-3xl pt-4">
      <div className="flex flex-wrap items-center gap-4">
        <span className="edit-cover portrait">
          <GameArt game={instance} />
        </span>
        <div className="grid min-w-0 flex-1 basis-52 gap-2">
          <h2 id={id}>Visual novel catalog</h2>
          <p className="muted">Local details for this installation. The library name and REZICS link stay separate.</p>
          <CoverEditor id={instance.id} />
        </div>
      </div>
      {entry.pending && <Pending>Reading catalog details…</Pending>}
      <Failure error={entry.error} retry={entry.reload} />
      {entry.data && !entry.pending && (
        <Editor
          key={instance.id}
          instance={instance}
          api={api}
          entry={entry.data}
          accept={entry.accept}
          reload={entry.reload}
        />
      )}
    </section>
  );
}
