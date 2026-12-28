import { X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { HomeRealmRequest } from '../features/pages/home-feed-realms';
import { m } from '../paraglide/messages.js';
import type { JoinedRealm, JoinedRealmResult } from './joined-realm-actions';
import { realmPickerQuery } from './realm-picker';
import { realmReference } from './realm-place';

export type JoinedRealmLookupProps = {
  read: (query: HomeRealmRequest, signal: AbortSignal) => Promise<JoinedRealmResult>;
  onChoose: (realm: JoinedRealm) => void;
  currentRealmId?: string | undefined;
  enabled?: boolean;
  onClear?: (() => void) | undefined;
  children?: ReactNode;
};

/** Key by the owning visit. Its read and selection callbacks guard the current reader and destination. */
export function JoinedRealmLookup({
  read,
  onChoose,
  currentRealmId,
  onClear,
  children,
  enabled = true,
}: JoinedRealmLookupProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<JoinedRealmResult | 'invalid' | 'loading' | null>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);
  if (!enabled && !text) return children;

  function edit(value: string) {
    request.current?.abort();
    request.current = null;
    setText(value);
    setResult(null);
    if (!value.trim()) onClear?.();
  }

  async function lookup() {
    if (request.current || !text.trim()) return;
    const query = realmPickerQuery(text, window.location.origin);
    if (!query) {
      setResult('invalid');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setResult('loading');
    try {
      const answer = await read(query, controller.signal);
      if (!controller.signal.aborted) setResult(answer);
    } catch {
      if (!controller.signal.aborted) setResult({ kind: 'unavailable' });
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  const answer = typeof result === 'object' ? result : null;
  const candidate = answer?.kind === 'ready' ? answer.realm : null;
  const error =
    result === 'invalid'
      ? m.realm_picker_invalid()
      : answer?.kind === 'none'
        ? m.my_realms_standing_none()
        : answer?.kind === 'pending'
          ? m.realm_membership_current_pending()
          : answer?.kind === 'unavailable'
            ? m.home_realm_unavailable()
            : null;
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="flex min-w-0 grow basis-52 items-center gap-1">
          <Input
            ref={input}
            aria-label={m.realm_picker_input()}
            placeholder={m.realm_picker_input()}
            aria-invalid={result === 'invalid'}
            aria-describedby={error ? id : undefined}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={2048}
            value={text}
            className="ui-control min-w-0 flex-1"
            onChange={(event) => edit(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              void lookup();
            }}
          />
          {text && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target shrink-0"
              aria-label={m.header_search_clear()}
              onClick={() => {
                edit('');
                input.current?.focus();
              }}
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
          disabled={!text.trim() || result === 'loading'}
          focusableWhenDisabled={result === 'loading'}
          onClick={() => void lookup()}
        >
          {result === 'loading' ? m.home_realm_loading() : m.home_realm_lookup()}
        </Button>
      </div>
      {error && (
        <p id={id} role="alert" className="text-sm">
          {error}
        </p>
      )}
      {candidate && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p id={id} role="status" className="min-w-0 grow wrap-anywhere">
            <bdi>{candidate.title}</bdi>
            <bdi className="block text-sm font-normal text-muted-foreground">
              {realmReference(candidate.realmId, candidate.address)}
            </bdi>
          </p>
          <Button
            type="button"
            className="ui-control h-auto min-h-10 max-w-full whitespace-normal"
            aria-describedby={id}
            aria-current={candidate.realmId === currentRealmId ? 'true' : undefined}
            disabled={candidate.realmId === currentRealmId}
            onClick={() => onChoose(candidate)}
          >
            {m.home_realm_select()}
          </Button>
        </div>
      )}
      {!text.trim() && children}
    </>
  );
}
