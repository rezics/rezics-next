import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { PublicationControls, usePublicationControls } from '../../community/publication-controls-view';
import type { PublicationSend } from '../../community/publication-subject-picker';
import type { PublicationPrepare } from '../../community/realm-publication-preparation';
import { changeRealmPublication, readRealmPublicationPreparation } from '../../community/space-actions';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';

const uuid = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const noSaved = () => {};
const prepareNative: PublicationPrepare = (input) => readRealmPublicationPreparation({ data: input });

/** Match only the exact local Realm route, never resolve or fetch a user-supplied URL. */
export function bookPublicationRealm(value: string, siteOrigin: string): string | null {
  const text = value.trim();
  if (uuid.test(text)) return text.toLowerCase();
  if (text.length > 2048 || !/^(?:\/|https?:\/\/)/i.test(text)) return null;
  try {
    const url = new URL(text, siteOrigin);
    if (url.origin !== siteOrigin || url.username || url.password) return null;
    const route = /^\/(?:(?<locale>[a-zA-Z-]+)\/)?realms\/(?<id>[^/]+)\/?$/.exec(url.pathname)?.groups;
    if (!route?.id || !uuid.test(route.id) || (route.locale && !locales.some((locale) => locale === route.locale)))
      return null;
    return route.id.toLowerCase();
  } catch {
    return null;
  }
}

export function BookRealmPublication({
  work,
  title,
  transport,
}: {
  work: string;
  title: string;
  transport?: { prepare: PublicationPrepare; send: PublicationSend } | undefined;
}) {
  const formId = useId();
  const session = useSession();
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [intent, setIntent] = useState<{ realm: string } | null>(null);
  const attempted = useRef<typeof intent>(null);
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
    noSaved,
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
    void choose({ id: work, title: '', label: '', labels: {}, types: [], cover: null });
  }, [choose, intent, locked, work]);

  const select = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signedIn || uncertain) return;
    const realm = bookPublicationRealm(text, window.location.origin);
    if (!realm) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setIntent({ realm });
  };

  return (
    <section aria-labelledby={formId + '-title'} className="min-w-0 space-y-3 rounded-xl border border-border p-4">
      <h2 id={formId + '-title'} className="text-lg font-semibold">
        {m.realm_publication_actions({ title })}
      </h2>
      <p className="text-sm text-muted-foreground">{m.realm_publication_scope()}</p>
      <form onSubmit={select} className="flex min-w-0 flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <label htmlFor={formId} className="text-sm font-medium">
            {m.following_reading_realm_id()}
          </label>
          <Input
            id={formId}
            className="min-h-11"
            placeholder="/realms/…"
            value={text}
            maxLength={2048}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? formId + '-error' : undefined}
            onChange={(event) => {
              setText(event.target.value);
              setInvalid(false);
            }}
          />
          {invalid && (
            <p id={formId + '-error'} role="alert" className="text-sm text-destructive">
              {m.realm_publication_invalid()}
            </p>
          )}
        </div>
        <Button type="submit" variant="outline" className="min-h-11" disabled={!signedIn || uncertain}>
          {m.realm_publication_read()}
        </Button>
      </form>
      {intent && (
        <PublicationControls
          control={control}
          refresh={async () => {
            await control.inspect();
          }}
          fixedWork
        />
      )}
    </section>
  );
}
