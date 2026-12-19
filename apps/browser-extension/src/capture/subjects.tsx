import { Discussions } from '../discussions';
import { useEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowUpRight, Search } from 'lucide-react';
import type { SavedClip } from './saved';
import { searchTerm, type Clipping } from '@rezics/web-clipper';
import { readPage } from './browser';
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

interface Candidate {
  id: string;
  label: string;
  details: string;
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function label(value: unknown) {
  if (!record(value)) return;
  const preferred = [value.en, ...Object.values(value)].find(
    (text): text is string => typeof text === 'string' && !!text.trim(),
  );
  return preferred?.slice(0, 256);
}

function candidates(value: unknown): Candidate[] {
  if (!record(value) || !Array.isArray(value.subjects) || value.subjects.length > 5 || !record(value.types))
    throw Error('Invalid response.');
  const seen = new Set<string>();
  const types = value.types;
  return value.subjects.map((item: unknown) => {
    if (
      !record(item) ||
      typeof item.id !== 'string' ||
      !uuid.test(item.id) ||
      seen.has(item.id.toLowerCase()) ||
      typeof item.type !== 'string'
    )
      throw Error('Invalid suggestion.');
    seen.add(item.id.toLowerCase());
    const details = [label(types[item.type])];
    if (record(item.facts))
      for (const facts of Object.values(item.facts)) {
        if (!Array.isArray(facts)) continue;
        for (const fact of facts) {
          if (!record(fact)) continue;
          if (fact.kind === 'time' && Number.isInteger(fact.year)) details.push(String(fact.year));
          if (fact.kind === 'item') details.push(label(fact.labels));
          if (fact.kind === 'code' && typeof fact.value === 'string') details.push(fact.value.slice(0, 120));
        }
      }
    return {
      id: item.id.toLowerCase(),
      label: label(item.labels) ?? 'Untitled Subject',
      details: details.filter(Boolean).slice(0, 4).join(' · '),
    };
  });
}

async function search(web: URL, query: string, signal: AbortSignal) {
  const permission = { origins: [web.protocol + '//' + web.hostname + '/*'] };
  const allowed = await chrome.permissions.request(permission);
  if (!allowed) return null;
  signal.throwIfAborted();
  const url = new URL('/api/search/suggestions', web);
  url.search = new URLSearchParams({ locale: 'en', q: query, limit: '5' }).toString();
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
  });
  if (!response.ok) throw Error('Lookup unavailable.');
  const result = candidates(await response.json());
  return (await chrome.permissions.contains(permission)) ? result : null;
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
      <div className="row">
        <Open href={subject}>Subject</Open>
        <Open href={subject + '?slot=save'}>Save to Library</Open>
        <Open href={origin + '/en/library/entries/' + id}>Library entry</Open>
        <Open href={origin + '/en/knowledge/new?subjectId=' + id}>New Knowledge note</Open>
      </div>
      <details>
        <summary>Discuss this Subject</summary>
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
      </details>
      <p className="clip-subtle">
        Only the IDs go into these links. Copy the citation or Markdown and paste it in the editor to include it.
      </p>
    </section>
  );
}

export function Subjects({
  webOrigin,
  clip,
  setId,
}: {
  webOrigin: string;
  clip?: SavedClip;
  setId?: (id: string) => void;
}) {
  const [query, setQuery] = useState<string>();
  const [input, setInput] = useState(() => (clip ? (resource(clip.url, webOrigin, 'subjects') ?? '') : ''));
  const [selected, select] = useState('');
  const [matches, setMatches] = useState<Candidate[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const chosen = clip?.subjectId ?? selected;
  const assign = setId ?? select;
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
    setBusy(true);
    setNotice('');
    try {
      const reading = await readPage({ kind: 'citation' });
      setPage(reading);
      changeQuery(searchTerm(new URL(reading.url)) ?? reading.identifiers[0]?.value ?? reading.title);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not read this page.');
    } finally {
      setBusy(false);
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

  if (uuid.test(chosen))
    return (
      <section className="stack">
        <div className="row justify-between">
          <h3>Linked Subject</h3>
          <Button variant="ghost" size="sm" onClick={() => assign('')}>
            Unlink
          </Button>
        </div>
        <p className="clip-subtle">{matches.find((item) => item.id === chosen)?.label ?? chosen}</p>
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
            value={text}
            maxLength={512}
            placeholder="Name or identifier"
            onChange={(event) => changeQuery(event.currentTarget.value)}
          />
        </label>
        <p className="clip-subtle">
          {term && !valid
            ? 'Shorten the query to 64 characters for suggestions.'
            : 'Only the query above goes to your chosen search service.'}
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
      {term && <Related key={term} term={term} />}
      {notice && <p role="status">{notice}</p>}
      {!!matches.length && (
        <div className="stack">
          <p className="clip-subtle">
            Suggestions can include other editions or works. Open a Subject to verify it before linking.
          </p>
          {matches.map((item) => (
            <div className="clip-choice" key={item.id}>
              <a href={webOrigin + '/en/subjects/' + item.id} target="_blank" rel="noreferrer noopener">
                <strong>{item.label}</strong>
                <span>{item.details || 'Open Subject'} ↗</span>
              </a>
              <Button size="sm" variant="outline" onClick={() => assign(item.id)}>
                Link
              </Button>
            </div>
          ))}
        </div>
      )}
      <details>
        <summary>Use a Subject link or ID</summary>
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
                Link Subject
              </Button>
            </div>
          ) : (
            input && <p role="status">Check the Subject address or ID.</p>
          )}
        </div>
      </details>
    </section>
  );
}
