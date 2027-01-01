import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Input } from '@rezics/ui/shadcn/input';
import { Search } from 'lucide-react';
import type { SavedClip } from './saved';
import { searchTerm, type Clipping } from '@rezics/web-clipper';
import { useCapture } from './services';
import type { Candidate } from './lookup';
import { Related } from './related';

import { uuid, publicationId } from './lookup';
import { Choices, Open, Reference, resource, NewKnowledgeNote } from './choice';
import { DiscussionDestination } from './discussion-destination';

function Destinations({ origin, id, clip }: { origin: string; id: string; clip?: SavedClip }) {
  const subject = origin + '/en/subjects/' + id;
  return (
    <section className="stack">
      <div className="clip-destinations">
        <Open href={subject}>Open Subject</Open>
        {!clip && <NewKnowledgeNote origin={origin} id={id} />}
        <Open href={subject + '?slot=save'}>Add to Library</Open>
        <Open href={origin + '/en/library/entries/' + id}>Open Library entry</Open>
      </div>
      <NativeDisclosure label="Discuss this Subject">
        {publicationId.test(id) ? (
          <DiscussionDestination key={id} origin={origin} id={id} clip={clip} />
        ) : (
          <p>Open this Subject to check available discussions.</p>
        )}
      </NativeDisclosure>
      <p className="clip-subtle">
        {clip
          ? 'These links open REZICS without your clip. For a note, use Copy for Notes below.'
          : 'These links open REZICS in a new tab.'}
      </p>
    </section>
  );
}

export function Subjects({
  webOrigin,
  active,
  clip,
  pendingLink,
  setId,
}: {
  webOrigin: string;
  active: boolean;
  clip?: SavedClip;
  pendingLink?: boolean;
  setId?: (id: string, hint?: string, tie?: boolean) => void;
}) {
  const { readPage, search, choices } = useCapture();
  const [query, setQuery] = useState<string>();
  const [selected, select] = useState<{ id: string; hint?: string; tie?: boolean }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const [matches, setMatches] = useState<Candidate[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const chosen = clip?.subjectId ?? selected?.id ?? '';
  const hint = clip?.subjectHint ?? selected?.hint;
  const tie = clip?.subjectTie ?? selected?.tie;
  const previous = useRef(chosen);
  useLayoutEffect(() => {
    if (previous.current === chosen) return;
    previous.current = chosen;
    const next = chosen ? heading.current : searchBox.current;
    next?.focus();
    next?.scrollIntoView({ block: 'center' });
  }, [chosen]);

  function assign(id: string, hint?: string, tie?: boolean) {
    pending.current?.abort();
    setBusy(false);
    if (setId) setId(id, hint, tie);
    else select({ id, hint, tie });
  }
  const [page, setPage] = useState<Clipping>();
  const source = clip ?? page;
  const sourceId = source ? resource(source.url, webOrigin, 'subjects')?.id : undefined;
  const text = query ?? (source && searchTerm(new URL(source.url))) ?? source?.title ?? '';
  const term = text.trim();
  const pasted = resource(term, webOrigin, 'subjects')?.id;
  const link = /^(?:[a-z][a-z0-9+.-]*:\/\/|\/|https?:|file:|data:|javascript:)/i.test(term);
  const valid = !!pasted || (!!term && !link && [...term].length <= 64);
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
      const result = pasted
        ? (await choices(new URL(webOrigin), { subject: pasted }, controller.signal))?.choices
        : await search(new URL(webOrigin), term, controller.signal);
      if (controller.signal.aborted) return;
      if (!result) setNotice('Site access is off. Retry to allow it or open Search.');
      else if (!result.length)
        setNotice(
          pasted ? 'No public match for this Subject.' : 'No suggestions. Check spelling or paste a Subject link.',
        );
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
          <h3 className="min-w-0 flex-1" ref={heading} tabIndex={-1} dir="auto">
            {hint || 'Subject'} {(!hint || tie) && <Reference id={chosen} label="Subject" />}
          </h3>
          <Button className="ui-control-sm" variant="ghost" size="sm" onClick={() => assign('')}>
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
        <Button className="ui-control" variant="outline" disabled={busy} onClick={() => void readCurrentPage()}>
          Use this page
        </Button>
      )}
      {source && (source.identifiers.length > 0 || !!source.quote || sourceId) && (
        <div className="stack">
          <p className="clip-subtle">Choose a clue to use as the query.</p>
          <div className="row">
            {sourceId && (
              <Button
                className="ui-control-sm"
                size="sm"
                variant="outline"
                onClick={() => changeQuery(webOrigin + '/en/subjects/' + sourceId)}
              >
                Use Subject link
              </Button>
            )}
            {source.quote && [...source.quote.exact].length <= 64 && (
              <Button
                className="ui-control-sm"
                size="sm"
                variant="outline"
                onClick={() => changeQuery(source.quote!.exact)}
              >
                Use passage
              </Button>
            )}
            {source.identifiers.map((item) => (
              <Button
                key={item.source + ':' + item.value}
                size="sm"
                variant="outline"
                className="ui-control-sm"
                onClick={() => changeQuery(item.value)}
              >
                {item.source} · {item.value}
              </Button>
            ))}
            <Button className="ui-control-sm" size="sm" variant="ghost" onClick={() => changeQuery(source.title)}>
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
            maxLength={2048}
            placeholder="Name, identifier or Subject link"
            onChange={(event) => changeQuery(event.currentTarget.value)}
          />
        </label>
        <p className="clip-subtle">
          {term && !valid
            ? link
              ? 'Use a Subject link from this REZICS site.'
              : 'Shorten the query to 64 characters for suggestions.'
            : pasted
              ? 'Look up sends only the Subject reference to REZICS.'
              : 'Look up sends only this search to REZICS.'}
        </p>
        <div className="row">
          <Button className="ui-control-sm" type="submit" size="sm" disabled={!valid || busy}>
            <Search aria-hidden />
            {busy ? 'Looking up…' : 'Look up'}
          </Button>
          {term && !pasted && !link && (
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
          <Choices
            origin={webOrigin}
            kind="Subject"
            matches={matches}
            action={clip ? 'Link' : 'Choose'}
            choose={(item, tie) => assign(item.id, [item.label, item.details].filter(Boolean).join(' · '), tie)}
          />
        </div>
      )}
      {pasted && !matches.length && !busy && (
        <NativeDisclosure label="Use a private or offline Subject">
          <p className="clip-subtle">Verify the destination yourself before using a link without a public preview.</p>
          <div className="row">
            <Open href={webOrigin + '/en/subjects/' + pasted}>Verify Subject</Open>
            <Button className="ui-control-sm" type="button" size="sm" onClick={() => assign(pasted)}>
              {clip ? 'Link without preview' : 'Choose without preview'}
            </Button>
          </div>
        </NativeDisclosure>
      )}
      {term && <Related key={term} term={term} active={active} />}
    </section>
  );
}
