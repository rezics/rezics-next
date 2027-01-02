import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { suppliedReference } from '../../resource-picker';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { realmHomePath } from '../../community/realm-destination';
import { realmShelfReturn } from '../../community/realm-reading-return';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { PublicationControls, usePublicationControls } from '../../community/publication-controls-view';
import type { CommunityRealmReading } from '../../community';
import {
  changeRealmPublication,
  readRealmPublicationPreparation,
  resolveBookPublicationRealmAddress,
} from '../../community/realm-publication-actions';
import { m } from '../../paraglide/messages.js';
import { getLocale, locales } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { BookRealmSameHome, type BookRealmHomeTransport } from './book-realm-same-home';

type PublicationPrepare = CommunityRealmReading['transport']['prepare'];
type PublicationSend = CommunityRealmReading['transport']['change'];

const uuid = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const address = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const prepareNative: PublicationPrepare = (input) => readRealmPublicationPreparation({ data: input });

type BookPublicationDestination = { kind: 'realm'; realm: string } | { kind: 'address'; address: string };

/** Match only a local destination; never resolve or fetch a user-supplied URL. */
export function bookPublicationDestination(value: string, siteOrigin: string): BookPublicationDestination | null {
  const text = value.trim();
  if (uuid.test(text)) return { kind: 'realm', realm: text.toLowerCase() };
  if (address.test(text)) return { kind: 'address', address: text.toLowerCase() };
  if (text.length > 2048 || !/^(?:\/|https?:\/\/)/i.test(text)) return null;
  try {
    const url = new URL(text, siteOrigin);
    if (url.origin !== siteOrigin || url.username || url.password) return null;
    const route = /^\/(?:(?<locale>[a-zA-Z-]+)\/)?realms(?<address>\/by-address)?\/(?<id>[^/]+)\/?$/.exec(
      url.pathname,
    )?.groups;
    if (!route?.id || (route.locale && !locales.some((locale) => locale === route.locale))) return null;
    if (!route.address && uuid.test(route.id)) return { kind: 'realm', realm: route.id.toLowerCase() };
    if (route.address && address.test(route.id)) return { kind: 'address', address: route.id.toLowerCase() };
    return null;
  } catch {
    return null;
  }
}

type BookRealmPublicationProps = {
  work: string;
  title: string;
  transport?: { prepare: PublicationPrepare; send: PublicationSend; inventory?: BookRealmHomeTransport } | undefined;
};
type ReviewedDestination = { realm: string; address: string };

export function BookRealmPublication(props: BookRealmPublicationProps) {
  const session = useSession();
  // Entries belong to this mounted editor and signed-in reader, never local storage.
  return (
    <BookRealmPublicationVisit
      key={JSON.stringify([props.work, session.state, session.subject])}
      {...props}
      session={session}
    />
  );
}

function BookRealmPublicationVisit({
  work,
  title,
  transport,
  session,
}: BookRealmPublicationProps & { session: ReturnType<typeof useSession> }) {
  const formId = useId();
  const [text, setText] = useState('');
  const [supplied, setSupplied] = useState<{ text: string; reader: string; csrf: string }>();
  const resolving = useRef<AbortController | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [intent, setIntent] = useState<ReviewedDestination | null>(null);
  const [recent, setRecent] = useState<ReviewedDestination[]>([]);
  const reviewOrigin = useRef<Element | null>(null);
  const attempted = useRef<typeof intent>(null);
  const [inventoryRevision, setInventoryRevision] = useState(0);
  const publicationSaved = useCallback(() => setInventoryRevision((value) => value + 1), []);
  const [lookup, setLookup] = useState<{ address: string; reader: string; csrf: string } | null>(null);
  const [lookupFailure, setLookupFailure] = useState<'denied' | 'unavailable' | null>(null);
  const csrf = session.csrfToken;
  const send = useMemo<PublicationSend>(
    () =>
      transport?.send ??
      ((input) =>
        csrf
          ? changeRealmPublication({ data: input, headers: { 'X-CSRF-Token': csrf } })
          : Promise.resolve({ kind: 'denied' })),
    [csrf, transport?.send],
  );
  const workSource = useMemo(() => ({ work }), [work]);
  const signedIn = session.state === 'signed-in' && Boolean(csrf);
  const control = usePublicationControls(
    intent?.realm ?? '',
    send,
    publicationSaved,
    [],
    signedIn && !!intent,
    session.subject ?? '',
    transport?.prepare ?? prepareNative,
    workSource,
    true,
  );
  const uncertain = control.busy || control.outcome?.kind === 'unavailable';
  const { choose, locked } = control;
  useEffect(() => {
    if (!intent || attempted.current === intent || locked) return;
    attempted.current = intent;
    void choose({ id: work });
  }, [choose, intent, locked, work]);

  useEffect(() => {
    if (!lookup) return;
    if (session.state !== 'signed-in' || lookup.reader !== session.subject || lookup.csrf !== session.csrfToken) {
      setLookup(null);
      return;
    }
    const abort = new AbortController();
    resolving.current = abort;
    void resolveBookPublicationRealmAddress({ data: { address: lookup.address }, signal: abort.signal })
      .then((result) => {
        if (abort.signal.aborted) return;
        if (result.kind === 'ready' && result.reader === lookup.reader)
          setIntent({ realm: result.realmId, address: `/realms/by-address/${lookup.address}` });
        else setLookupFailure(result.kind === 'unavailable' ? 'unavailable' : 'denied');
      })
      .catch(() => {
        if (!abort.signal.aborted) setLookupFailure('unavailable');
      })
      .finally(() => {
        if (!abort.signal.aborted) setLookup(null);
      });
    return () => abort.abort();
  }, [lookup, session.state, session.subject, session.csrfToken]);

  const prepared = control.preparation;
  const current = control.current;
  useEffect(() => {
    if (!intent || !prepared || prepared.realm.realmId !== intent.realm || !current()) return;
    // Retain only the entered destination, not private names, commands, or a claim it remains accessible.
    setRecent((previous) => {
      const existing = previous.find((item) => item.realm === intent.realm);
      if (!existing) return [...previous, intent].slice(-5);
      // Keep the list order stable while using it with the keyboard.
      if (existing.address === intent.address) return previous;
      return previous.map((item) => (item.realm === intent.realm ? intent : item));
    });
  }, [current, intent, prepared]);

  const reopen = (previous: ReviewedDestination) => {
    if (!signedIn || uncertain || lookup) return;
    reviewOrigin.current = document.activeElement;
    setSupplied(undefined);
    setText(previous.realm);
    setInvalid(false);
    setLookupFailure(null);
    // The previous address labels the exact reviewed Realm. Never retarget a previous Realm address.
    setIntent({ ...previous });
  };

  const select = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setSupplied(undefined);
    if (!signedIn || !session.subject || !csrf || uncertain || lookup) return;
    const destination = bookPublicationDestination(text, window.location.origin);
    setLookupFailure(null);
    if (!destination) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    reviewOrigin.current = event ? document.activeElement : null;
    if (destination.kind === 'realm') setIntent({ realm: destination.realm, address: destination.realm });
    else {
      // Retire the previous review before starting the new lookup.
      setIntent(null);
      setLookup({ address: destination.address, reader: session.subject, csrf });
    }
  };

  useVisibleRead(
    supplied,
    supplied &&
      supplied.text === text &&
      supplied.reader === session.subject &&
      supplied.csrf === csrf &&
      signedIn &&
      !uncertain &&
      !lookup &&
      !intent
      ? 240
      : null,
    () => select(),
  );
  const locale = getLocale();
  const shelf =
    intent && control.outcome?.kind === 'saved'
      ? realmShelfReturn({
          href: `/${locale}${realmHomePath(intent.realm)}`,
          locale,
          node: 'publications',
          id: control.action === 'publish' ? work : undefined,
        })
      : undefined;
  const otherDestinations = recent.filter((item) => item.realm !== intent?.realm);
  return (
    <section aria-labelledby={formId + '-title'} className="min-w-0 space-y-3 border-t border-border pt-4">
      <h2 id={formId + '-title'} className="text-lg font-semibold">
        {m.realm_publication_actions({ title })}
      </h2>
      <form onSubmit={select} className="flex min-w-0 flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <label htmlFor={formId} className="text-sm font-medium">
            {m.realm_publication_destination()}
          </label>
          <Input
            id={formId}
            placeholder="/realms/by-address/…"
            value={text}
            maxLength={2048}
            disabled={uncertain}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? formId + '-error' : undefined}
            onChange={(event) => {
              // A newly typed destination must not leave the old Realm actionable.
              reviewOrigin.current = null;
              resolving.current?.abort();
              const text = event.currentTarget.value;
              const pasted = (event.nativeEvent as InputEvent).inputType === 'insertFromPaste';
              setSupplied(
                signedIn &&
                  csrf &&
                  session.subject &&
                  (pasted || uuid.test(text.trim())) &&
                  suppliedReference(event, bookPublicationDestination)
                  ? { text, reader: session.subject, csrf }
                  : undefined,
              );
              setIntent(null);
              setLookup(null);
              setLookupFailure(null);
              setText(event.target.value);
              setInvalid(false);
            }}
          />
          {invalid && (
            <p id={formId + '-error'} role="alert" className="text-sm text-destructive">
              {m.realm_publication_invalid_destination()}
            </p>
          )}
        </div>
        <Button type="submit" variant="outline" className="ui-control" disabled={!signedIn || uncertain || !!lookup}>
          {m.realm_publication_read()}
        </Button>
      </form>
      {lookup && <p role="status">{m.realm_publication_reading()}</p>}
      {lookupFailure && (
        <p role="status">
          {lookupFailure === 'denied'
            ? m.realm_publication_check_denied()
            : m.realm_publication_preparation_unavailable()}
        </p>
      )}
      {intent && (
        <PublicationControls
          control={control}
          refresh={async () => {
            await control.inspect();
          }}
          fixedWork
          reviewOrigin={reviewOrigin}
        />
      )}
      {shelf && (
        <a className={buttonVariants({ variant: 'outline', className: 'ui-control' })} href={shelf}>
          {m.realm_publication_open_shelf()}
        </a>
      )}
      {otherDestinations.length > 0 && (
        <div role="group" aria-labelledby={formId + '-recent'} className="min-w-0 space-y-1">
          <p id={formId + '-recent'} className="text-sm text-muted-foreground">
            {m.realm_publication_reviewed_here()}
          </p>
          <ul className="flex min-w-0 flex-wrap gap-2">
            {otherDestinations.map((previous) => (
              <li key={previous.realm} className="min-w-0 max-w-full">
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={!signedIn || uncertain || !!lookup}
                  title={previous.address}
                  onClick={() => reopen(previous)}
                >
                  <bdi dir="ltr">
                    {shortenIdentifier(
                      previous.address,
                      recent.map((item) => item.address),
                    )}
                  </bdi>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {signedIn && session.subject && csrf && (
        <BookRealmSameHome
          work={work}
          reader={session.subject}
          credential={csrf}
          revision={inventoryRevision}
          locked={uncertain || !!lookup}
          open={(realm) => reopen({ realm, address: realm })}
          read={transport?.inventory}
        />
      )}
    </section>
  );
}
