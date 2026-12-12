import type { TemplateCapabilities, TemplateCommand, TemplateResult } from '@rezics/document/template-library';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, useReaderVisit, useSession } from '../session';
import { templateCapabilities, TemplateError, writeTemplate } from './api';

export const actionClass = 'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11';
export const templateReads = ['creation-templates'] as const;

type Visit = {
  current: () => boolean;
  key: string;
  signedIn: boolean;
  capabilities: TemplateCapabilities;
  writable: boolean;
};

const Context = createContext<Visit | null>(null);

export function useTemplateVisit() {
  const visit = useContext(Context);
  if (!visit) throw new Error('A template visit is required');
  return visit;
}

export function templateFailure(reason: unknown) {
  if (reason instanceof TemplateError) {
    if (reason.code === 'template_read_only') return m.tpl_gallery_read_only();
    switch (reason.status) {
      case 401:
        return m.account_sign_in();
      case 403:
        return m.tpl_gallery_denied();
      case 404:
        return m.tpl_gallery_missing();
      case 409:
        return m.tpl_gallery_conflict();
      case 410:
        return m.tpl_gallery_off();
      case 400:
      case 422:
        return m.tpl_gallery_invalid();
    }
  }
  return m.dependency_unavailable_message();
}

export function ReadFailure({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 py-3" role="alert">
      {templateFailure(error)}
      <Button variant="outline" type="button" size="sm" className={actionClass} onClick={retry}>
        {m.board_directory_retry()}
      </Button>
    </div>
  );
}

type BoundaryProps = { scope: string; children: ReactNode };

export function TemplateBoundary(props: BoundaryProps) {
  return useContext(Context) ? props.children : <ReaderBoundary {...props} />;
}

function ReaderBoundary({ scope, children }: BoundaryProps) {
  const client = useQueryClient();
  const login = useSession();
  const source = browserObservation(client);
  const observed = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getServerSnapshot);
  const locale = getLocale();
  const visit = useReaderVisit(scope, locale, getLocale);
  const ready =
    login.state === observed.state &&
    (observed.state === 'signed-out' ||
      (observed.state === 'signed-in' && login.subject === observed.observation.subject));
  const query = useQuery({
    queryKey: ['template-library-capabilities'],
    queryFn: ({ signal }) => templateCapabilities(signal),
    enabled: ready,
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  if (login.state === 'unavailable') return <p role="alert">{m.dependency_unavailable_message()}</p>;
  if (query.isError && !query.data) return <ReadFailure error={query.error} retry={() => void query.refetch()} />;
  if (!ready || !query.data || !visit.isCurrent()) return <p role="status">{m.candidate_loading()}</p>;
  if (query.data.mode === 'off') return <p role="status">{m.tpl_gallery_off()}</p>;
  const key = locale + '-' + (observed.state === 'signed-in' ? observed.observation.id : 'guest');
  return (
    <Context.Provider
      key={key}
      value={{
        key,
        current: () => source.getSnapshot() === observed && visit.current(),
        signedIn: observed.state === 'signed-in',
        writable: !!login.csrfToken && query.data.mode === 'active' && !query.isError,
        capabilities: query.data,
      }}
    >
      {query.isError ? <ReadFailure error={query.error} retry={() => void query.refetch()} /> : null}
      {query.data.mode === 'read-only' ? (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          {m.tpl_gallery_read_only()}
        </p>
      ) : null}
      {children}
    </Context.Provider>
  );
}

/** Keep an unacknowledged command's exact key available only to the same editor and reader. */
export function useTemplateWrite() {
  const visit = useTemplateVisit();
  const client = useQueryClient();
  const active = useRef<AbortController | null>(null);
  const previous = useRef<{ body: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  useLayoutEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
      previous.current = null;
    },
    [],
  );
  async function send(command: TemplateCommand, acknowledge: (result: TemplateResult) => void) {
    if (!visit.writable || !visit.current() || active.current) return;
    const request = new AbortController();
    active.current = request;
    const current = () => active.current === request && visit.current();
    const body = JSON.stringify(command);
    const key = previous.current?.body === body ? previous.current.key : crypto.randomUUID();
    previous.current = { body, key };
    setBusy(true);
    setFailure(undefined);
    let result: TemplateResult;
    try {
      result = await writeTemplate(command, key, request.signal);
    } catch (error) {
      if (current()) {
        setFailure(error);
        if (error instanceof TemplateError && error.status < 500) previous.current = null;
        if (error instanceof TemplateError && (error.status === 409 || error.status === 410 || error.status === 503))
          void client.invalidateQueries({ queryKey: ['template-library-capabilities'] });
      }
      return;
    } finally {
      if (active.current === request) {
        active.current = null;
        setBusy(false);
      }
    }
    if (!visit.current() || request.signal.aborted) return;
    previous.current = null;
    acknowledge(result);
    void client.invalidateQueries({ queryKey: templateReads });
  }
  return {
    send,
    busy,
    failure,
    notice: failure ? (
      <p role="alert" className="text-sm text-destructive">
        {templateFailure(failure)}
      </p>
    ) : null,
  };
}
