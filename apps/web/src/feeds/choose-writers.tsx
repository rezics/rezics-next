import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Users, X } from 'lucide-react';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { preset } from './model';
import { firstPosition, targetPosition } from './feed-trail';
import { Retry, useUpdateRead } from './update-read';
import { useFeed } from './use-feed';

type Writer = { id: string; handle: string; name?: string | null | undefined };
type Props = {
  busy: boolean;
  subscribed: string[];
  authors: Writer[];
  start: (ids: string[]) => Promise<boolean>;
};

export function ChooseWriters(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!props.busy) setOpen(value);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant={props.subscribed.length ? 'outline' : 'default'}
            className="ui-control max-sm:px-3"
            title={m.feeds_lettersdesk_choose()}
            disabled={props.busy}
          >
            <Users aria-hidden />{' '}
            <span className={props.subscribed.length ? 'max-sm:sr-only' : undefined}>
              {m.feeds_lettersdesk_choose()}
            </span>
          </Button>
        }
      />
      <DialogContent showCloseButton={false} className="max-h-[90dvh] grid-rows-[auto_auto_minmax(0,1fr)_auto]">
        <DialogTitle>{m.feeds_lettersdesk_choose()}</DialogTitle>
        <DialogDescription>{m.feeds_lettersdesk_hint()}</DialogDescription>
        {open && (
          <Writers
            {...props}
            cancel={() => setOpen(false)}
            start={async (ids) => {
              const ok = await props.start(ids);
              if (ok) setOpen(false);
              return ok;
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Writers({ subscribed, authors, start, busy, cancel }: Props & { cancel: () => void }) {
  const [picked, pick] = useState<string[]>([]);
  const changes = picked.filter((id) => !subscribed.includes(id));
  const full = subscribed.length + changes.length >= 16;
  const { query, data, position, next, load, unavailable, enabled } = useFeed(preset('channels'), 'sources');
  const page = data?.pages.at(-1);
  const ids = [...new Set(page?.sources.flatMap(({ accountId }) => (accountId ? [accountId] : [])))];
  const directory = useUpdateRead(
    ['following', ids, query.dataUpdatedAt],
    ids.length > 0 && !query.isFetching,
    async (options) => {
      const { updateAuthors } = await import('./actions');
      return updateAuthors({ ...options, data: { ...options.data, lookup: { ids } } });
    },
  );
  const following =
    directory.isError || directory.isPaused || directory.isFetching
      ? []
      : ids.flatMap((id) => directory.data?.find((author) => author.id === id) ?? []);
  const candidates = following.filter((writer) => !subscribed.includes(writer.id));
  // Keep cross-page choices by ID. Resolve their current handles again on each page.
  const elsewhere = changes.filter((id) => !ids.includes(id));
  const earlier = useUpdateRead(
    ['earlier-writers', elsewhere, query.dataUpdatedAt],
    elsewhere.length > 0 && !query.isFetching,
    async (options) => {
      const { updateAuthors } = await import('./actions');
      return updateAuthors({ ...options, data: { ...options.data, lookup: { ids: elsewhere } } });
    },
  );
  const resolving = query.isFetching || directory.isFetching || earlier.isFetching;
  const known = earlier.isError || resolving || earlier.isPaused ? [] : (earlier.data ?? []);
  const missing = picked.filter((id) => ![...authors, ...candidates, ...known].some((writer) => writer.id === id));
  const remove = (id: string) => pick(picked.filter((value) => value !== id));
  function choice(writer: Writer) {
    const selected = picked.includes(writer.id);
    return (
      <label
        key={writer.id}
        className="flex min-h-11 cursor-pointer items-center gap-3 border-b py-2 text-sm wrap-anywhere"
      >
        <Checkbox
          checked={selected}
          disabled={busy || (!selected && full && !subscribed.includes(writer.id))}
          onCheckedChange={() => (selected ? remove(writer.id) : pick([...picked, writer.id]))}
        />
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          {writer.name && <bdi className="font-medium">{writer.name}</bdi>}
          <bdi className="text-muted-foreground">@{writer.handle}</bdi>
        </span>
      </label>
    );
  }
  return (
    <>
      <div className="min-w-0 overflow-y-auto overscroll-contain">
        {authors.length > 0 && (
          <>
            <h3 className="font-semibold">{m.feeds_lettersdesk_subscribed()}</h3>
            {authors.map(choice)}
          </>
        )}
        <h3 className="font-semibold not-first:mt-4">{m.library_following()}</h3>
        {!enabled || unavailable || data?.replaceFailed ? (
          <Retry retry={() => load({ target: data?.replaceFailed ?? firstPosition(), append: false })} />
        ) : query.isFetching || (ids.length > 0 && directory.isFetching) ? (
          <p role="status">{m.candidate_loading()}</p>
        ) : ids.length > 0 && directory.isPaused ? (
          <p role="status">{m.feeds_issuefind_offline()}</p>
        ) : ids.length > 0 && directory.isError ? (
          <Retry retry={() => void directory.refetch()} />
        ) : (
          <>
            {(page?.partial || following.length < ids.length) && (
              <Retry message={m.feeds_partial()} retry={() => load()} />
            )}
            {candidates.map(choice)}
            {!candidates.length && !page?.partial && following.length === ids.length && (
              <p className="text-sm text-muted-foreground">{m.feeds_lettersdesk_empty()}</p>
            )}
            {page?.stalled && (
              <Retry message={m.home_feed_cursor()} retry={() => load({ target: firstPosition(), append: false })} />
            )}
          </>
        )}
        <VisitedPageNavigation
          current={position.cursor}
          trail={position.trail}
          offered={next}
          section={m.library_following()}
          busy={busy || query.isFetching}
          onSelect={(cursor, direction) => load({ target: targetPosition(position, cursor, direction), append: false })}
        />
      </div>
      <div className="grid min-w-0 gap-2">
        {full && (
          <p role="status" className="text-sm">
            {m.feeds_author_updates_limit()}
          </p>
        )}
        {!resolving && (elsewhere.length > 0 || missing.length > 0) && (
          <div className="flex max-h-24 flex-wrap gap-1 overflow-auto">
            {earlier.isError && <Retry retry={() => void earlier.refetch()} />}
            {picked
              .filter((id) => elsewhere.includes(id) || missing.includes(id))
              .map((id) => {
                const writer = known.find((entry) => entry.id === id);
                return (
                  <Button
                    key={id}
                    className="ui-control max-w-full whitespace-normal wrap-anywhere"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => remove(id)}
                  >
                    {writer ? '@' + writer.handle : m.access_unknown_account() + ' · ' + shortenIdentifier(id, picked)}
                    <X aria-label={m.library_remove()} />
                  </Button>
                );
              })}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button className="ui-control" variant="outline" disabled={busy} onClick={cancel}>
            {m.action_cancel()}
          </Button>
          <Button
            className="ui-control max-w-full whitespace-normal"
            disabled={busy || !picked.length || !!missing.length || resolving}
            onClick={() => void start(picked)}
          >
            {changes.length
              ? m.feeds_lettersdesk_subscribe({ count: changes.length })
              : m.feeds_lettersdesk_begin({ count: picked.length })}
          </Button>
        </div>
      </div>
    </>
  );
}
