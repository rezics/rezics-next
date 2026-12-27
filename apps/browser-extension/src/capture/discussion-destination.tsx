import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Discussions } from '../discussions';
import { Choices, Open, Reference, general, realmTarget } from './choice';
import type { Candidate, ChoicePage, ChoiceQuery } from './lookup';
import { useCapture } from './services';
import type { SavedClip } from './saved';

type Destination = Candidate & { tie?: boolean };

function RealmPicker({
  origin,
  choose,
  cancel,
}: {
  origin: string;
  choose: (value: Destination) => void;
  cancel: () => void;
}) {
  const { choices } = useCapture();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<ChoicePage>();
  const [exact, setExact] = useState<Candidate[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const target = realmTarget(query, origin);
  const wrongLink = !target && /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(query.trim());
  const term = query.trim().toLowerCase();
  const matches =
    exact ??
    (page?.choices ?? []).filter(
      (item) =>
        !term ||
        item.label.toLowerCase().includes(term) ||
        item.details.toLowerCase().includes(term) ||
        item.id === target?.realm ||
        item.details === target?.address,
    );
  function clear() {
    pending.current?.abort();
    setExact(undefined);
    setBusy(false);
    setNotice('');
  }
  async function read(request: ChoiceQuery) {
    clear();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const result = await choices(new URL(origin), request, controller.signal);
      if (controller.signal.aborted) return;
      if (!result) return setNotice('Allow site access to look up public Realms.');
      if ('realms' in request) {
        const rows = request.cursor ? (page?.choices ?? []) : [];
        const merged = new Map([...rows, ...result.choices].map((item) => [item.id, item]));
        setPage({ choices: [...merged.values()], next: result.next });
      } else {
        setExact(result.choices);
      }
    } catch {
      if (!controller.signal.aborted) setNotice('Could not load public Realms. Try again or verify a link yourself.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="stack">
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && target) void read(target);
        }}
      >
        <label className="field">
          Find a Realm
          <Input
            type="search"
            autoFocus
            value={query}
            maxLength={2048}
            placeholder="Name, address or Realm link"
            onChange={(event) => {
              clear();
              setQuery(event.currentTarget.value);
            }}
          />
        </label>
        <p className="clip-subtle">
          Names filter the public Realms loaded here. Exact lookup sends only a Realm address or reference to REZICS.
        </p>
        <div className="row">
          {(!page || exact || notice) && (
            <Button
              className="ui-control-sm"
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => read({ realms: 'all' })}
            >
              Browse public Realms
            </Button>
          )}
          {target && (
            <Button className="ui-control-sm" type="submit" size="sm" disabled={busy}>
              Look up {target.realm ? 'Realm' : 'address'}
            </Button>
          )}
          <Button className="ui-control-sm" type="button" size="sm" variant="ghost" onClick={cancel}>
            Cancel
          </Button>
        </div>
      </form>
      {wrongLink ? (
        <p role="status">Use a Realm link from this REZICS site.</p>
      ) : busy ? (
        <p role="status">Looking up…</p>
      ) : notice ? (
        <p role="status">{notice}</p>
      ) : !matches.length && (page || exact) ? (
        <p role="status">
          {exact ? 'No public match. Verify the link or try a different address.' : 'No matching Realms loaded.'}
        </p>
      ) : null}
      {!busy && (
        <Choices
          origin={origin}
          kind="Realm"
          action="Choose"
          matches={matches}
          choose={(item, tie) => choose({ ...item, tie })}
        />
      )}
      {!exact && page?.next && (
        <Button
          className="ui-control-sm"
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => read({ realms: 'all', cursor: page.next! })}
        >
          More public Realms
        </Button>
      )}
      {target?.realm && !exact?.length && !busy && (
        <NativeDisclosure label="Use a private or offline Realm">
          <p className="clip-subtle">Verify the Realm before using it without a public preview.</p>
          <div className="row">
            <Open href={origin + '/en/realms/' + target.realm}>Verify Realm</Open>
            <Button
              className="ui-control-sm"
              type="button"
              size="sm"
              onClick={() => choose({ id: target.realm!, label: '', details: '' })}
            >
              Choose without preview
            </Button>
          </div>
        </NativeDisclosure>
      )}
      <Open href={origin + '/en/realms'}>Open Realm directory</Open>
    </div>
  );
}

export function DiscussionDestination({ origin, id, clip }: { origin: string; id: string; clip?: SavedClip }) {
  const [realm, setRealm] = useState<Destination>();
  const [choosing, setChoosing] = useState(false);
  const place = realm?.id ?? general;
  const current = useRef<HTMLParagraphElement>(null);
  function finish(value?: Destination) {
    setRealm(value);
    setChoosing(false);
    requestAnimationFrame(() => current.current?.focus());
  }
  if (choosing) return <RealmPicker origin={origin} choose={finish} cancel={() => finish(realm)} />;
  return (
    <div className="stack">
      <p tabIndex={-1} ref={current} className="wrap-anywhere">
        <strong dir="auto">{realm ? realm.label || 'Realm' : 'General forum'}</strong>
        {realm?.details && (
          <span className="clip-subtle">
            {' '}
            · <bdi>{realm.details}</bdi>
          </span>
        )}
        {realm && (realm.tie || !realm.label) && (
          <>
            {' '}
            <Reference label="Realm" id={realm.id} />
          </>
        )}
      </p>
      <div className="row">
        <Open href={origin + '/en/subjects/' + id + '/publish/' + place + '/discussion'}>Open composer</Open>
        <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={() => setChoosing(true)}>
          {realm ? 'Change Realm' : 'Choose a Realm'}
        </Button>
        {realm && (
          <Button className="ui-control-sm" type="button" size="sm" variant="ghost" onClick={() => finish()}>
            Use general forum
          </Button>
        )}
      </div>
      <Discussions key={id + place} web={origin} subject={id} place={place} clip={clip} />
    </div>
  );
}
