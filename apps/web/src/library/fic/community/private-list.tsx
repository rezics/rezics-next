import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../../search/visited-pages';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ListPlus } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { collectionFindHref } from '../../../subject/collection-return';
import { planLists, reviewPlanList } from '../../collections/plan/commands';
import { planCopy } from '../../collections/plan/copy';
import {
  useCollectionCurrentAdmission,
  type CollectionAdmission,
} from '../../collections/reader/collection-current-admission';
import type { CollectionDestination } from '../../collections/reader/collection-read';
import { control } from '../visit';
import { privateListCopy } from './private-list-copy';
import { placeRecommendation } from './private-list-actions';

type Page = NonNullable<Awaited<ReturnType<typeof planLists>>>;
type End = 'first' | 'last';

// The visit may cover the Post while a receipt is in flight. Keep only the original
// coordinates and key above the card, never the recommendation or a list title.
export type Placement = {
  collectionId: string;
  revisionId: string;
  key: string;
  position: End;
  memberId?: string;
};

type Props = {
  viewer: string;
  postId: string;
  revisionId: string;
  isCurrent: () => boolean;
  refresh: () => void;
  placement: Placement | undefined;
  remember: (item: Placement | undefined) => void;
};

export function PrivateList(props: Props) {
  const admission = useCollectionCurrentAdmission(JSON.stringify([props.viewer, props.postId, props.revisionId]));
  return <Chooser key={admission.episode} {...props} admission={admission} />;
}

function Chooser({
  viewer,
  postId,
  revisionId,
  isCurrent,
  refresh,
  placement,
  remember,
  admission,
}: Props & { admission: CollectionAdmission }) {
  const locale = getLocale();
  const copy = privateListCopy[locale];
  const lists = planCopy[locale];
  const opener = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [page, setPage] = useState<Page & { pages: CursorPage[] }>();
  const [target, select] = useState<CollectionDestination>();
  const [position, move] = useState<End>(placement?.position ?? 'last');
  const [error, setError] = useState('');
  const current = () =>
    isCurrent() &&
    admission.current('collection.list') &&
    admission.current('collection.get') &&
    admission.current('collection_member.create');
  if (!current()) return null;

  const done = !!placement?.memberId;
  const pending = placement && !done ? placement : undefined;
  const ids = page?.lists.map((row) => row.id);
  const href = placement && collectionFindHref(locale, placement.collectionId, '', placement.memberId);
  const link = 'ui-control inline-flex items-center text-sm font-medium text-destination underline underline-offset-4';

  async function run(work: (headers: Record<string, string>) => Promise<void>) {
    const csrf = admission.csrf('collection_member.create');
    if (!csrf || lock.current || !current()) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await work({ 'X-CSRF-Token': csrf });
    } catch {
      if (current()) setError(m.library_collections_read_failed());
    } finally {
      lock.current = false;
      if (admission.retained()) {
        setBusy(false);
        requestAnimationFrame(() => status.current?.focus());
      }
    }
  }

  function browse(pages: CursorPage[] = firstCursorPage()) {
    const cursor = pages.at(-1)?.cursor ?? null;
    void run(async (headers) => {
      select(undefined);
      setPage(undefined);
      const result = await planLists({ data: { viewer, title: title.trim(), cursor }, headers });
      if (!current()) return;
      if (result) setPage({ ...result, pages });
      else setError(m.library_collections_read_failed());
    });
  }

  function review(collectionId: string) {
    void run(async (headers) => {
      select(undefined);
      const list = await reviewPlanList({ data: { viewer, collectionId }, headers }).catch(() => null);
      if (!current()) return;
      if (!list) {
        setPage(undefined);
        setError(m.library_collection_move_destination_changed());
      } else select(list);
    });
  }

  function add(list: CollectionDestination) {
    void run(async (headers) => {
      const intent = pending ?? { collectionId: list.id, position, revisionId, key: crypto.randomUUID() };
      if (list.id !== intent.collectionId || revisionId !== intent.revisionId) return;
      remember(intent);
      const result = await placeRecommendation({
        data: { viewer, locale, postId, reviewedTitle: list.title, ...intent },
        headers,
      }).catch(() => null);
      if (!current() || !result || result.state === 'unknown') return;
      if (result.state === 'placed') {
        remember({ ...intent, memberId: result.memberId });
        return;
      }
      // A new refusal cannot disprove an earlier commit after a lost receipt.
      if (!pending) remember(undefined);
      if (result.state === 'source') {
        refresh();
        return;
      }
      select(undefined);
      setPage(undefined);
      setError(result.state === 'full' ? m.library_collection_full() : m.library_collection_move_destination_changed());
    });
  }

  function show() {
    if (!current()) return;
    setOpen(true);
    if (pending) review(pending.collectionId);
    else {
      remember(undefined);
      browse();
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {done && (
        <a className={link} href={href}>
          {lists.open}
        </a>
      )}
      <Button
        ref={opener}
        type="button"
        className={control}
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={show}
      >
        <ListPlus className="size-4" aria-hidden />
        {pending ? m.collection_save_retry_original() : done ? copy.another : copy.title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!lock.current) setOpen(next);
        }}
        title={copy.title}
        description={copy.scope}
        closeLabel={m.library_entry_reading_close()}
        finalFocus={() => opener.current ?? false}
      >
        <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
          {!placement && !target && (
            <form
              className="flex min-w-0 gap-2"
              autoComplete="off"
              onSubmit={(event) => {
                event.preventDefault();
                browse();
              }}
            >
              <Input
                className="ui-control min-w-0"
                type="search"
                disabled={busy}
                maxLength={200}
                value={title}
                placeholder={m.library_collections_prefix()}
                aria-label={m.library_collections_search()}
                onChange={(event) => {
                  setPage(undefined);
                  setError('');
                  setTitle(event.target.value);
                }}
              />
              <Button type="submit" className={control} disabled={busy}>
                {m.search_submit()}
              </Button>
            </form>
          )}
          <div ref={status} tabIndex={-1} className="space-y-1 rounded-sm focus-visible:outline-offset-2">
            {target && (
              <p className="font-medium">
                <bdi>{target.title}</bdi> · <code className="text-xs">{shortenIdentifier(target.id, ids)}</code> ·{' '}
                {m.library_visibility_private()}
              </p>
            )}
            <div role="status" className="text-muted-foreground">
              {busy
                ? pending && target
                  ? m.library_collection_save_pending()
                  : m.access_loading()
                : done
                  ? m.library_collection_paste_added()
                  : !target && page?.lists.length === 0
                    ? lists.noList
                    : null}
            </div>
            {error && <p role="alert">{error}</p>}
            {!busy && pending && (
              <p role="alert">{pending.revisionId === revisionId ? m.collection_save_unknown_help() : lists.changed}</p>
            )}
          </div>
          {!target && !placement && (
            <>
              <ul className="divide-y">
                {page?.lists.map((row) => (
                  <li key={row.id}>
                    <Button
                      type="button"
                      className={control + ' w-full justify-between gap-2 text-start'}
                      variant="ghost"
                      disabled={busy}
                      onClick={() => review(row.id)}
                    >
                      <bdi>{row.title}</bdi>
                      <code className="text-xs text-muted-foreground">{shortenIdentifier(row.id, ids)}</code>
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {error && !page && (
                  <Button type="button" className={control} variant="outline" disabled={busy} onClick={() => browse()}>
                    {m.collection_discovery_retry()}
                  </Button>
                )}
                {page && (
                  <VisitedPageNavigation
                    section={m.library_collections_search()}
                    busy={busy}
                    {...cursorPageNavigation(page.pages, page.next, browse)}
                  />
                )}
                {admission.current('collection.create') && (
                  <a
                    href={'/' + locale + '/collections/new?from=lists'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={link}
                  >
                    {m.collection_lists_new()}
                    <span className="sr-only">{m.books_catalogue_new_tab()}</span>
                  </a>
                )}
              </div>
            </>
          )}
          {target && !done && (
            <>
              <fieldset className="flex flex-wrap gap-x-5" disabled={busy || !!pending}>
                <legend className="sr-only">{m.library_collection_move_review_placement()}</legend>
                {(['first', 'last'] as const).map((end) => (
                  <label key={end} className="ui-control flex items-center gap-2">
                    <input type="radio" name="placement" checked={position === end} onChange={() => move(end)} />
                    {copy[end]}
                  </label>
                ))}
              </fieldset>
              {!pending && <p className="text-muted-foreground">{m.favorites_choose_destination()}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  className={control}
                  disabled={busy || (pending && pending.revisionId !== revisionId)}
                  onClick={() => add(target)}
                >
                  {pending ? m.collection_save_retry_original() : copy.add}
                </Button>
                {!pending && (
                  <Button type="button" className={control} variant="ghost" disabled={busy} onClick={() => browse()}>
                    {copy.another}
                  </Button>
                )}
              </div>
            </>
          )}
          {pending && !busy && !target && (
            <Button className={control} type="button" variant="outline" onClick={() => review(pending.collectionId)}>
              {m.collection_discovery_retry()}
            </Button>
          )}
          {placement && !busy && (
            <a className={link} href={href}>
              {done ? lists.open : m.library_collection_move_open_destination()}
            </a>
          )}
        </div>
      </ResponsiveDialog>
    </div>
  );
}
