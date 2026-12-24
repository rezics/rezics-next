import { Discussions } from '../discussions';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowUpRight, Search } from 'lucide-react';
import type { SavedClip } from './saved';
import { searchTerm, type Clipping } from '@rezics/web-clipper';
import { useCapture } from './services';
import type { Candidate } from './lookup';
import { Related } from './related';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The Web publication composer admits only the current Subject and Realm ID versions.
const publicationId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const globalPlace = '00000000-0000-8000-8000-000000000000';

function resource(value: string, webOrigin: string, route: 'subjects' | 'realms') {
  const input = value.trim();
  if (uuid.test(input)) return input.toLowerCase();
  try {
    const url = new URL(input);
    const [, locale, kind, id] = url.pathname.split('/');
    if (url.origin === webOrigin && !url.username && !url.password && locale && kind === route && id && uuid.test(id))
      return id.toLowerCase();
  } catch {
    return;
  }
}

export function Open({ href, children }: { href: string; children: string }) {
  return (
    <a
      className={buttonVariants({ size: 'sm', variant: 'outline', className: 'clip-open' })}
      href={href}
      rel="noreferrer noopener"
      target="_blank"
    >
      {children}
      <ArrowUpRight aria-hidden />
    </a>
  );
}

function Destinations({ origin, id, clip }: { origin: string; id: string; clip?: SavedClip }) {
  const [realm, setRealm] = useState('');
  const realmId = resource(realm, origin, 'realms');
  const place = !realm.trim()
    ? globalPlace
    : realmId && publicationId.test(realmId) && realmId !== globalPlace
      ? realmId
      : undefined;
  const subject = origin + '/en/subjects/' + id;
  return (
    <section className="stack">
      <div className="clip-destinations">
        <Open href={subject}>Open Subject</Open>
        <Open href={origin + '/en/knowledge/new?subjectId=' + id}>New Knowledge note</Open>
        <Open href={subject + '?slot=save'}>Add to Library</Open>
        <Open href={origin + '/en/library/entries/' + id}>Open Library entry</Open>
      </div>
      <NativeDisclosure label="Discuss this Subject">
        <div className="stack">
          <label className="field">
            Realm link or ID
            <Input
              value={realm}
              maxLength={2048}
              placeholder="Leave empty for the general forum"
              onChange={(e) => setRealm(e.currentTarget.value)}
            />
          </label>
          <div className="row">
            <Open href={origin + '/en/realms'}>Browse Realms</Open>
            {place && publicationId.test(id) ? (
              <Open href={subject + '/publish/' + place + '/discussion'}>Open composer</Open>
            ) : (
              <p role="status">
                {publicationId.test(id)
                  ? 'Enter a REZICS Realm link or ID.'
                  : 'Open this Subject to check available discussions.'}
              </p>
            )}
          </div>
          {place && publicationId.test(id) && (
            <Discussions key={id + place} web={origin} subject={id} place={place} clip={clip} />
          )}
        </div>
      </NativeDisclosure>
      <p className="clip-subtle">
        {clip
          ? 'These links open REZICS without your clip. Paste a citation or Markdown to include it.'
          : 'These links open REZICS in a new tab.'}
      </p>
    </section>
  );
}

export function Subjects({
  webOrigin,
  clip,
  pendingLink,
  setId,
}: {
  webOrigin: string;
  clip?: SavedClip;
  pendingLink?: boolean;
  setId?: (id: string, hint?: string) => void;
}) {
  const { readPage, search } = useCapture();
  const [query, setQuery] = useState<string>();
  const [input, setInput] = useState(() => (clip ? (resource(clip.url, webOrigin, 'subjects') ?? '') : ''));
  const [selected, select] = useState<{ id: string; hint?: string }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const [matches, setMatches] = useState<Candidate[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const chosen = clip?.subjectId ?? selected?.id ?? '';
  const hint = clip?.subjectHint ?? selected?.hint;
  const previous = useRef(chosen);
  useLayoutEffect(() => {
    if (previous.current === chosen) return;
    previous.current = chosen;
    const next = chosen ? heading.current : searchBox.current;
    next?.focus();
    next?.scrollIntoView({ block: 'center' });
  }, [chosen]);

  function assign(id: string, hint?: string) {
    pending.current?.abort();
    setBusy(false);
    if (setId) setId(id, hint);
    else select({ id, hint });
  }
  const [page, setPage] = useState<Clipping>();
  const source = clip ?? page;
  const text = query ?? (source && searchTerm(new URL(source.url))) ?? source?.title ?? '';
  const term = text.trim();
  const valid = !!term && [...term].length <= 64;
  const pasted = resource(input, webOrigin, 'subjects');
  function changeQuery(value: string) {
    pending.current?.abort();
    setQuery(value);
    setBusy(false);
    setNotice('');
    setMatches([]);
  }

  async function readCurrentPage() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setNotice('');
    try {
      const reading = await readPage({ kind: 'citation' });
      if (controller.signal.aborted) return;
      setPage(reading);
      changeQuery(searchTerm(new URL(reading.url)) ?? reading.identifiers[0]?.value ?? reading.title);
    } catch (error) {
      if (!controller.signal.aborted) {
        setBusy(false);
        setNotice(error instanceof Error ? error.message : 'Could not read this page.');
      }
    }
  }

  async function submit() {
    if (!valid) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMatches([]);
    setNotice('');
    try {
      const result = await search(new URL(webOrigin), term, controller.signal);
      if (controller.signal.aborted) return;
      if (!result) setNotice('Site access is off. Retry to allow it or open Search.');
      else if (!result.length) setNotice('No suggestions. Check spelling or paste a Subject link.');
      else setMatches(result);
    } catch {
      if (!controller.signal.aborted)
        setNotice('Could not reach Subject suggestions. Check site access or your connection and retry.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function description(item: Candidate) {
    const ambiguous = matches.some(
      (other) => other.id !== item.id && other.label === item.label && other.details === item.details,
    );
    return [item.details, (!item.details || ambiguous) && item.id].filter(Boolean).join(' · ');
  }

  if (uuid.test(chosen))
    return (
      <section className="stack">
        <div className="row justify-between">
          <h3 className="min-w-0 flex-1" ref={heading} tabIndex={-1} dir="auto">
            {hint || chosen}
          </h3>
          <Button variant="ghost" size="sm" onClick={() => assign('')}>
            {clip ? 'Unlink' : 'Change'}
          </Button>
        </div>
        {pendingLink && <p className="clip-subtle">Save the clip to keep this link on your device.</p>}
        <Destinations origin={webOrigin} id={chosen} clip={clip} />
      </section>
    );

  return (
    <section className="stack">
      {!clip && (
        <Button variant="outline" disabled={busy} onClick={() => void readCurrentPage()}>
          Use this page
        </Button>
      )}
      {source && (source.identifiers.length > 0 || !!source.quote) && (
        <div className="stack">
          <p className="clip-subtle">Choose a clue to use as the query.</p>
          <div className="row">
            {source.quote && [...source.quote.exact].length <= 64 && (
              <Button size="sm" variant="outline" onClick={() => changeQuery(source.quote!.exact)}>
                Use passage
              </Button>
            )}
            {source.identifiers.map((item) => (
              <Button
                key={item.source + ':' + item.value}
                size="sm"
                variant="outline"
                className="ui-control-sm max-w-full whitespace-normal wrap-anywhere"
                onClick={() => changeQuery(item.value)}
              >
                {item.source} · {item.value}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => changeQuery(source.title)}>
              Use title
            </Button>
          </div>
        </div>
      )}
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          Subject search
          <Input
            type="search"
            ref={searchBox}
            value={text}
            maxLength={512}
            placeholder="Name or identifier"
            onChange={(event) => changeQuery(event.currentTarget.value)}
          />
        </label>
        <p className="clip-subtle">
          {term && !valid
            ? 'Shorten the query to 64 characters for suggestions.'
            : 'Look up sends only this search to REZICS.'}
        </p>
        <div className="row">
          <Button type="submit" size="sm" disabled={!valid || busy}>
            <Search aria-hidden />
            {busy ? 'Looking up…' : 'Look up'}
          </Button>
          {term && (
            <>
              <Open href={webOrigin + '/en/search?q=' + encodeURIComponent(term.toWellFormed())}>Search</Open>
              <Open href={'https://www.google.com/search?q=' + encodeURIComponent(term.toWellFormed())}>Google</Open>
            </>
          )}
        </div>
      </form>
      {notice && <p role="status">{notice}</p>}
      {!!matches.length && (
        <div className="stack">
          <p className="clip-subtle">Open a title to verify the work and edition.</p>
          {matches.map((item) => (
            <div className="clip-choice" key={item.id}>
              <a href={webOrigin + '/en/subjects/' + item.id} target="_blank" rel="noreferrer noopener">
                <strong>{item.label}</strong>
                <span>{description(item)} ↗</span>
              </a>
              <Button
                size="sm"
                variant="outline"
                aria-label={(clip ? 'Link ' : 'Choose ') + item.label + ' · ' + description(item)}
                onClick={() => assign(item.id, item.label + ' · ' + description(item))}
              >
                {clip ? 'Link' : 'Choose'}
              </Button>
            </div>
          ))}
        </div>
      )}
      {term && <Related key={term} term={term} />}
      <NativeDisclosure label="Use a Subject link or ID">
        <div className="stack">
          <Input
            aria-label="Subject link or ID"
            value={input}
            maxLength={2048}
            placeholder="Paste a REZICS Subject link"
            onChange={(e) => setInput(e.currentTarget.value)}
          />
          {pasted ? (
            <div className="row">
              <Open href={webOrigin + '/en/subjects/' + pasted}>Verify</Open>
              <Button size="sm" onClick={() => assign(pasted)}>
                {clip ? 'Link Subject' : 'Choose Subject'}
              </Button>
            </div>
          ) : (
            input && <p role="status">Check the Subject address or ID.</p>
          )}
        </div>
      </NativeDisclosure>
    </section>
  );
}
