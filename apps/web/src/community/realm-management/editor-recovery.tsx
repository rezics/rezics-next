import { Button } from '@rezics/ui/shadcn/button';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { readRealmEditor, type EditorRead } from './editor-read';

type Check = { kind: 'waiting' | 'checking' } | EditorRead;

export function useRealmEditorCheck(
  field: 'apps' | 'schedule',
  realmId: string,
  subject: string | null | undefined,
  active: boolean,
  current: () => boolean,
) {
  const [observation, setObservation] = useState<Check>();
  const reading = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => reading.current?.abort(), [field, realmId, subject]);
  function reset() {
    reading.current?.abort();
    reading.current = null;
    setObservation(undefined);
  }
  function check() {
    reset();
    setObservation({ kind: 'waiting' });
  }
  useVisibleRead(observation, active && observation?.kind === 'waiting' ? 0 : null, () => {
    if (!subject || !current()) return;
    const request = new AbortController();
    reading.current = request;
    setObservation({ kind: 'checking' });
    const finish = (value: EditorRead) => {
      if (request.signal.aborted || reading.current !== request || !current()) return;
      reading.current = null;
      setObservation(value.kind === field || value.kind === 'denied' ? value : { kind: 'unavailable' });
    };
    void readRealmEditor({ data: { realmId, subject, field }, signal: request.signal }).then(finish, () =>
      finish({ kind: 'unavailable' }),
    );
  });
  return { observation, check, reset };
}

export function RealmEditorComparison({
  state,
  check,
  resolve,
  matches,
  children,
}: {
  state: Check | { kind: 'settings' } | undefined;
  check: () => void;
  resolve?: ((keep: boolean) => void) | undefined;
  matches: boolean;
  children: ReactNode;
}) {
  if (!state) return null;
  if (state.kind === 'unavailable')
    return (
      <div className="space-y-2">
        <p role="status" className="text-sm">
          {m.realm_edit_read_failed()}
        </p>
        <Button type="button" variant="outline" className="ui-control" onClick={check}>
          {m.realm_appearance_refresh()}
        </Button>
      </div>
    );
  if (state.kind !== 'apps' && state.kind !== 'schedule' && state.kind !== 'settings')
    return <p role="status">{m.rw_realm_checking()}</p>;
  return (
    <div className="min-w-0 space-y-3 border-s-2 ps-3 text-sm wrap-anywhere">
      <div role="status" className="font-semibold">
        {matches ? m.realm_appearance_matches() : m.realm_appearance_current()}
      </div>
      {!matches && children}
      {resolve && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="ui-control" onClick={() => resolve(true)}>
            {m.realm_appearance_review()}
          </Button>
          {!matches && (
            <Button type="button" variant="outline" className="ui-control" onClick={() => resolve(false)}>
              {m.realm_appearance_discard()}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
