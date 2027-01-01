import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { homeRealmAddress } from '../pages/realm-lookup';
import { useId, useState } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { createHomeRealmSelection } from './home-feed-realms';

type Selection = ReturnType<typeof createHomeRealmSelection>;
export function HomeFeedRealmControl({
  selection,
  snapshot,
  locale,
  origin,
}: {
  selection: Selection;
  snapshot: ReturnType<Selection['snapshot']>;
  locale: string;
  origin: string;
}) {
  const id = useId();
  const [pasted, queue] = useState<{ selection: Selection; address: string }>();
  const [address, setAddress] = useState('');
  const options = { locale: locale as Locale };
  const busy = snapshot.status === 'loading';
  useVisibleRead(pasted, pasted?.selection === selection && pasted.address === address && !busy ? 240 : null, () => {
    queue(undefined);
    void selection.lookup(address, origin);
  });
  const failure = !['idle', 'ready', 'loading'].includes(snapshot.status);
  const messages = {
    invalid: m.home_realm_invalid,
    unavailable: m.home_realm_unavailable,
    not_found: m.home_realm_not_found,
    denied: m.home_feed_denied,
    auth: m.home_feed_auth,
    closed: m.home_feed_closed,
  };
  return (
    <section className="space-y-2" aria-label={m.home_realm_label({}, options)} aria-busy={busy}>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          queue(undefined);
          void selection.lookup(address, origin);
        }}
      >
        <Label htmlFor={id} className="basis-full">
          {m.home_realm_label({}, options)}
        </Label>
        <Input
          className="grow basis-36 placeholder:text-sm"
          id={id}
          value={address}
          maxLength={2048}
          autoComplete="off"
          placeholder={m.home_realm_hint({}, options)}
          aria-describedby={`${id}-hint`}
          onChange={(event) => {
            const value = event.target.value;
            selection.editAddress();
            setAddress(value);
            queue(undefined);
            if ((event.nativeEvent as InputEvent).inputType !== 'insertFromPaste' || !value.includes('/')) return;
            try {
              if (homeRealmAddress(value, origin)) queue({ selection, address: value });
            } catch {
              // Invalid or external URLs stay in the field for explicit correction.
            }
          }}
        />
        <Button
          className="ui-control max-sm:size-11 max-sm:px-0"
          type="submit"
          variant="outline"
          disabled={busy || !address}
        >
          <Search aria-hidden className="sm:hidden" />
          <span className="max-sm:sr-only">{m.home_realm_lookup({}, options)}</span>
        </Button>
      </form>
      <p id={`${id}-hint`} className="sr-only">
        {m.home_realm_hint({}, options)}
      </p>
      {snapshot.selected ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 break-words">
            {m.home_realm_selected({}, options)}: {snapshot.selected.title}
            {snapshot.selected.address ? ` /realms/by-address/${snapshot.selected.address}` : ''}
          </p>
          <Button
            className="ui-control"
            variant="outline"
            disabled={busy}
            onClick={() => {
              queue(undefined);
              void selection.refresh();
            }}
          >
            {m.home_realm_refresh({}, options)}
          </Button>
          <Button
            className="ui-control"
            variant="ghost"
            onClick={() => {
              queue(undefined);
              selection.clear();
            }}
          >
            {m.home_realm_clear({}, options)}
          </Button>
        </div>
      ) : null}
      {snapshot.candidate ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 break-words">
            {snapshot.candidate.title}
            {snapshot.candidate.address ? ` /realms/by-address/${snapshot.candidate.address}` : ''}
          </p>
          <Button className="ui-control" variant="secondary" onClick={() => selection.select()}>
            {m.home_realm_select({}, options)}
          </Button>
        </div>
      ) : null}
      {busy ? <p role="status">{m.home_realm_loading({}, options)}</p> : null}
      {failure ? (
        <div role="alert" className="space-y-2">
          <p>{messages[snapshot.status as keyof typeof messages]({}, options)}</p>
          {snapshot.status !== 'invalid' ? (
            <Button className="ui-control" variant="outline" onClick={() => void selection.retry()}>
              {m.home_realm_retry({}, options)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {snapshot.changed ? <p role="status">{m.home_realm_changed({}, options)}</p> : null}
    </section>
  );
}
