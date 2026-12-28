import { isSidebarSettings } from '@rezics/client';
import { TermIdentity } from '../zones/term-identity';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Check, PinOff, Plus, SlidersHorizontal, X } from 'lucide-react';
import { lazy, Suspense, useContext, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { SidebarContext } from '../shell/sidebar-controls';
import { interestKey, type DiscoveryTerm, type Interest } from './topic-selection';

const Picker = lazy(async () => ({ default: (await import('./interest-picker')).InterestPicker }));

export function InterestEditor({ choices, compact }: { choices?: Interest[] | undefined; compact?: boolean }) {
  const { settings, save, busy } = useContext(SidebarContext);
  const [open, setOpen] = useState(false);
  const label =
    settings.interests?.length || settings.hiddenBookInterests?.length || settings.bookShelfPins?.length
      ? m.feeds_topic_edit()
      : m.feeds_topic_add();
  if (!save) return null;
  return (
    <Dialog open={open} onOpenChange={(value) => !busy && setOpen(value)}>
      <DialogTrigger
        render={
          <Button
            variant={settings.interests?.length ? 'ghost' : 'outline'}
            size={compact ? 'icon' : 'sm'}
            aria-label={label}
            title={label}
            className="ui-touch-target h-auto whitespace-normal py-2"
          />
        }
      >
        <SlidersHorizontal aria-hidden />
        {!compact && label}
      </DialogTrigger>
      {open && <InterestForm choices={choices} close={() => setOpen(false)} />}
    </Dialog>
  );
}

export function UnpinChoices({
  pins,
  locked,
  unpin,
}: {
  pins: string[];
  locked: boolean;
  unpin: (id: string, keyboard: boolean) => void;
}) {
  const { settings } = useContext(SidebarContext);
  const choices = pins.map((id) => ({
    id,
    title:
      settings.topicFeeds?.find((item) => item.id === id)?.title ??
      settings.searchFeeds?.find((item) => item.id === id)?.title ??
      id,
  }));
  const peers = identityPeers(
    choices,
    (item) => item.id,
    (item) => [item.title],
  );
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      {choices.map(({ id, title }) => {
        const matches = peers.get(id);
        const label = matches ? title + ' · ' + shortenIdentifier(id, matches) : title;
        return (
          <Button
            key={id}
            variant="outline"
            size="sm"
            disabled={locked}
            className="ui-touch-target h-auto max-w-full whitespace-normal py-1.5 text-start"
            onClick={(event) => unpin(id, !event.detail)}
          >
            <PinOff aria-hidden />
            <bdi className="min-w-0 wrap-anywhere">{m.books_discovery_unpin({ label })}</bdi>
          </Button>
        );
      })}
    </div>
  );
}

function InterestForm({ choices, close }: { choices: Interest[] | undefined; close: () => void }) {
  const { settings, busy, save } = useContext(SidebarContext);
  const current = JSON.stringify([
    settings.interests ?? [],
    settings.hiddenBookInterests ?? [],
    settings.bookShelfPins ?? [],
  ]);
  const [original] = useState(current);
  // The search field loads on demand. Start on the dialog so Tab reaches it before Cancel.
  const dialog = useRef<HTMLDivElement>(null);
  const [pins, setPins] = useState(settings.bookShelfPins ?? []);
  const [hidden, setHidden] = useState<DiscoveryTerm[]>(settings.hiddenBookInterests ?? []);
  const [draft, setDraft] = useState(settings.interests ?? []);
  const [error, setError] = useState(false);
  const stale = original !== current;
  const next = { ...settings, interests: draft, hiddenBookInterests: hidden };
  if (pins.length) next.bookShelfPins = pins;
  else delete next.bookShelfPins;
  const valid = isSidebarSettings(next);
  const locked = busy || stale;
  const selected = new Set(draft.map(interestKey));
  function update(interest: Interest, keep: boolean) {
    if (locked) return;
    setError(false);
    const others = draft.filter((item) => interestKey(item) !== interestKey(interest));
    setDraft(keep ? [interest, ...others] : others);
  }
  const available = [
    ...(choices ?? []),
    ...draft.filter((item) => !choices?.some((choice) => interestKey(choice) === interestKey(item))),
  ];
  return (
    <DialogContent
      ref={dialog}
      initialFocus={choices ? undefined : dialog}
      className="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-lg"
      showCloseButton={!busy}
    >
      <div className="ui-overlay-heading flex min-w-0 items-baseline justify-between gap-2">
        <DialogTitle className="min-w-0 text-balance">{m.feeds_topic_add()}</DialogTitle>
        <output className="shrink-0 text-sm tabular-nums text-muted-foreground">{draft.length} / 16</output>
      </div>
      <DialogDescription>{choices ? m.feeds_topic_hint() : m.feeds_topic_search_hint()}</DialogDescription>
      {!choices && (
        <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
          <Picker disabled={locked || draft.length >= 16} onAdd={(item) => update(item, true)} />
        </Suspense>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 empty:hidden">
        {available.map((item, index) => {
          const key = interestKey(item);
          const active = selected.has(key);
          const local = choices && index < choices.length;
          const Icon = active ? (local ? Check : X) : Plus;
          const peers = available.filter((v) => v.label === item.label && v.property === item.property);
          const label =
            peers.length < 2 ? item.label : m.bd_names_choice({ label: item.label, position: peers.indexOf(item) + 1 });
          const choice = (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={active ? 'secondary' : 'outline'}
              aria-pressed={active}
              disabled={locked || (!active && draft.length >= 16)}
              className="ui-touch-target h-auto max-w-full whitespace-normal py-1.5 text-start"
              onClick={() => update(item, !active)}
            >
              <Icon aria-hidden />
              <span className="min-w-0 wrap-anywhere">
                <bdi>{label}</bdi>
                <span className="text-xs font-normal text-muted-foreground">
                  {' '}
                  · {item.property === 'schema:genre' ? m.feeds_topic_genre() : m.feeds_topic_tag()}
                </span>
              </span>
            </Button>
          );
          const firstOutside = choices && index === choices.length;
          if (peers.length < 2 && !firstOutside) return choice;
          return (
            <div key={key} className="contents">
              {firstOutside && <p className="mt-2 w-full text-sm text-muted-foreground">{m.feeds_topic_elsewhere()}</p>}
              <div className="min-w-0">
                {choice}
                {peers.length > 1 && (
                  <NativeDisclosure
                    className="px-2 text-muted-foreground wrap-anywhere"
                    label={
                      <>
                        {m.bd_names_ids()}
                        <span className="sr-only"> {label}</span>
                      </>
                    }
                  >
                    <TermIdentity item={item} peers={peers} />
                  </NativeDisclosure>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {!!pins.length && (
        <div className="min-w-0 space-y-1.5">
          <h3 className="text-sm font-medium">{m.books_discovery_pinned()}</h3>
          <UnpinChoices pins={pins} locked={locked} unpin={(id) => setPins(pins.filter((key) => key !== id))} />
          <p className="text-sm text-muted-foreground">{m.books_discovery_pin_hint()}</p>
        </div>
      )}
      {!!hidden.length && (
        <div className="flex flex-wrap gap-1.5">
          <h3 className="w-full text-sm font-medium">{m.books_discovery_hidden()}</h3>
          {hidden.map((item) => (
            <Button
              key={interestKey(item)}
              variant="outline"
              size="sm"
              disabled={locked}
              className="ui-touch-target h-auto max-w-full whitespace-normal text-start"
              onClick={() => setHidden(hidden.filter((other) => other !== item))}
            >
              <bdi className="min-w-0 wrap-anywhere">
                {item.label} · {item.property === 'schema:genre' ? m.feeds_topic_genre() : m.feeds_topic_tag()}
              </bdi>
              <span className="text-muted-foreground">{m.books_discovery_unhide()}</span>
            </Button>
          ))}
        </div>
      )}
      {!!settings.topicFeeds?.length && <p className="text-sm text-muted-foreground">{m.feeds_topic_retained()}</p>}
      {(error || stale || !valid) && (
        <p role="alert">{stale ? m.sidebar_conflict() : !valid ? m.feeds_topic_space() : m.sidebar_save_error()}</p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button className="ui-touch-target" variant="outline" onClick={close} disabled={busy}>
          {m.action_cancel()}
        </Button>
        <Button
          className="ui-touch-target"
          disabled={locked || !valid || original === JSON.stringify([draft, hidden, pins])}
          onClick={async () => {
            if (await save?.(next, 'inline')) close();
            else setError(true);
          }}
        >
          {busy ? m.library_collection_save_pending() : m.library_copy_save()}
        </Button>
      </div>
    </DialogContent>
  );
}
