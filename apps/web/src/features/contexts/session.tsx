import { useMemo, useRef, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { personalRead } from '../../kernel/query';
import { useSession } from '../../session/query';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import {
  changeContextWorkspace,
  readContextCreation,
  readContextDirectory,
  readContextSettings,
  readContextSubjectChoice,
  readContextTargets,
  readContextWorkspace,
} from './actions';
import type { DirectoryWindowNavigation } from './directory-window-navigation';
import { directoryScopeFor, useDirectoryWindow } from './directory-return';
import type { SettingsRead } from './settings';
import type { SubjectChoiceReader } from './subject-choice';
import { ContextAdmissions, ContextWork, useContextVisit, type ContextAdmission } from './lifetime';
import {
  contextQueryKey,
  unavailable,
  type Actions,
  type Command,
  type DirectoryInput,
  type DirectoryWorkspace,
  type MutationResult,
  type Result,
  type Workspace,
} from './model';
import { ContextCreateView, ContextDetailView, ContextDirectoryView, ContextFeedback } from './view';

type Mode = { mode: 'directory'; input: DirectoryInput } | { mode: 'create' } | { mode: 'detail'; id: string };
type AdmissionProps = { admissions: ContextAdmissions; admission: ContextAdmission; locale: string };

function VisitSession({
  admissions,
  admission,
  locale,
  navigation,
  ...props
}: Mode & AdmissionProps & { navigation?: DirectoryWindowNavigation }) {
  const client = useQueryClient();
  const address = props.mode === 'detail' ? props.id : props.mode === 'directory' ? props.input : null;
  const visit = useContextVisit(
    client,
    admissions,
    admission,
    contextQueryKey(admission.reader, locale, props.mode, address),
  );
  const directoryScope = useMemo(() => directoryScopeFor(admission), [admission]);
  const firstRead = useRef(true);
  const query = useQuery({
    ...personalRead,
    queryKey: visit.key,
    queryFn: ({ signal }) => {
      const movement = navigation?.request(
        props.mode === 'directory' ? props.input.cursor : undefined,
        firstRead.current,
      );
      firstRead.current = false;
      return visit.read<DirectoryWorkspace | Result<Actions> | Result<Workspace>>(
        signal,
        (signal) => {
          visit.assertCurrent();
          const options = { headers: visit.headers, signal };
          if (props.mode === 'directory') return readContextDirectory({ data: props.input, ...options });
          if (props.mode === 'create') return readContextCreation(options);
          return readContextWorkspace({
            data: { id: props.id, ...(visit.session ? { session: visit.session } : {}) },
            ...options,
          });
        },
        (result) => {
          if (props.mode === 'directory' && 'page' in result) {
            if (result.page.kind === 'ready') navigation?.accept(props.input.cursor, movement);
            else navigation?.failed();
          }
          if (props.mode === 'detail' && 'session' in result) visit.session = result.session ?? visit.session;
        },
      );
    },
    gcTime: 0,
    retry: false,
  });
  async function reload() {
    if (!visit.live()) return;
    const result = await query.refetch();
    if (!visit.live()) return;
    return result;
  }
  async function submit(command: Command): Promise<MutationResult> {
    visit.assertCurrent();
    await client.cancelQueries({ queryKey: visit.key, exact: true });
    visit.assertCurrent();
    try {
      const result = await changeContextWorkspace({ data: command, headers: visit.headers, signal: visit.signal });
      visit.assertCurrent();
      if (props.mode === 'detail') {
        visit.session = result.session ?? visit.session;
        if (result.kind === 'confirmed') {
          visit.session = result.current.session ?? visit.session;
          client.setQueryData(visit.key, result.current);
        } else {
          // Current denial/conflict and unknown outcomes drop the previous private payload.
          client.setQueryData(visit.key, unavailable);
          await reload();
        }
      } else await reload();
      visit.assertCurrent();
      return result;
    } catch (error) {
      visit.assertCurrent();
      throw error;
    }
  }
  const loadSettings = useMemo(
    () => async (digest?: string) => {
      visit.assertCurrent();
      const result = await readContextSettings({
        data: {
          ...(digest ? { digest } : {}),
          ...(visit.session ? { session: visit.session } : {}),
        },
        headers: visit.headers,
        signal: visit.signal,
      });
      visit.assertCurrent();
      if ('session' in result) visit.session = result.session ?? visit.session;
      return result as SettingsRead;
    },
    [visit],
  );
  const context = props.mode === 'detail' ? props.id : undefined;
  const restoreChoice = useMemo<SubjectChoiceReader>(
    () => async (id, signal) => {
      visit.assertCurrent();
      if (!context) return null;
      const combined = AbortSignal.any([signal, visit.signal]);
      combined.throwIfAborted();
      const result = await readContextSubjectChoice({
        data: { id, context, locale, ...(visit.session ? { session: visit.session } : {}) },
        headers: visit.headers,
        signal: combined,
      });
      visit.assertCurrent();
      combined.throwIfAborted();
      return result.kind === 'ready' ? result.value : null;
    },
    [visit, context, locale],
  );
  const search = useMemo(
    () => async (text: string, signal: AbortSignal) => {
      visit.assertCurrent();
      const combined = AbortSignal.any([signal, visit.signal]);
      combined.throwIfAborted();
      try {
        const result = await readContextTargets({ data: { text, locale }, headers: visit.headers, signal: combined });
        visit.assertCurrent();
        combined.throwIfAborted();
        if (result.kind !== 'ready') throw new Error('Context targets unavailable');
        return result.value;
      } catch (error) {
        visit.assertCurrent();
        throw error;
      }
    },
    [visit, locale],
  );
  return (
    <ContextWork.Provider key={JSON.stringify(visit.key)} value={visit.live}>
      {props.mode === 'directory' ? (
        <ContextDirectoryView
          locale={locale}
          directoryScope={directoryScope}
          input={props.input}
          data={
            query.isFetching
              ? null
              : query.isError
                ? { page: unavailable, creation: unavailable }
                : ((query.data as DirectoryWorkspace | undefined) ?? null)
          }
          reload={reload}
          {...(navigation ? { navigation } : {})}
        />
      ) : props.mode === 'create' ? (
        <ContextCreateView
          locale={locale}
          actions={
            query.isFetching
              ? null
              : query.isError
                ? unavailable
                : ((query.data as Result<Actions> | undefined) ?? null)
          }
          submit={submit}
          reload={reload}
          loadSettings={loadSettings}
        />
      ) : (
        <ContextDetailView
          id={props.id}
          directoryScope={directoryScope}
          locale={locale}
          data={
            query.isFetching
              ? null
              : query.isError
                ? unavailable
                : ((query.data as Result<Workspace> | undefined) ?? null)
          }
          submit={submit}
          reload={reload}
          search={search}
          restoreChoice={restoreChoice}
          loadSettings={loadSettings}
        />
      )}
    </ContextWork.Provider>
  );
}

const serverAdmission = () => null;
/** Personal work belongs to one successful session admission, never just subject equality. */
export function ContextSession(props: Mode) {
  const { state, subject } = useSession();
  const client = useQueryClient();
  const admissions = useMemo(() => new ContextAdmissions(client), [client]);
  const admission = useSyncExternalStore(admissions.subscribe, admissions.snapshot, serverAdmission);
  const locale = getLocale();
  if (state === 'unknown') return <p role="status">{m.ctxw_loading()}</p>;
  if (state !== 'signed-in' || !admission || admission.reader !== subject)
    return (
      <ContextFeedback locale={locale} failure={{ kind: state === 'signed-out' ? 'signed-out' : 'unavailable' }} />
    );
  const identity = JSON.stringify([
    admission.id,
    locale,
    props.mode === 'directory' ? [props.mode, props.input.query, props.input.deleted] : props,
  ]);
  return props.mode === 'directory' ? (
    <DirectoryComposition key={identity} {...props} admissions={admissions} admission={admission} locale={locale} />
  ) : (
    <VisitSession key={identity} {...props} admissions={admissions} admission={admission} locale={locale} />
  );
}
export function ContextPending() {
  return <p role="status">{m.ctxw_loading()}</p>;
}
export function ContextRouteError() {
  const router = useRouter();
  return <ContextFeedback locale={getLocale()} failure={unavailable} retry={() => void router.invalidate()} />;
}

function DirectoryComposition(props: Mode & AdmissionProps) {
  const navigation = useDirectoryWindow(
    directoryScopeFor(props.admission),
    props.locale,
    props.mode === 'directory' ? props.input : undefined,
  );
  return (
    <VisitSession
      key={JSON.stringify(props.mode === 'directory' ? props.input : props.mode)}
      {...props}
      {...(navigation ? { navigation } : {})}
    />
  );
}
