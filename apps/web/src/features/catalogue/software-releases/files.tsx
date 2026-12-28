import { useQuery } from '@tanstack/react-query';
import { catalogueWebUrl } from '@rezics/definitions/contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type MouseEventHandler,
} from 'react';
import { m } from '../../../paraglide/messages.js';
import { useSession } from '../../../session/query';
import { PageReadError } from '../../pages/page-read-failure';
import { loadSubjectConnections } from '../../pages/subject-connections-query';
import { createConnectionWindow, type ConnectionWindowResume } from '../../pages/subject-connections-window';
import { subjectPageQuery } from '../../pages/subject-queries';
import { isRecord } from '../../pages/shared';
import { StatementReferenceGroups } from '../statement-reference-groups';
import { candidateContext } from '../candidate-context';
import { catalogueEntries } from '../catalogue-entry';
import { fileDescriptionLanguage } from '../file-description-language';
import { fileDescriptionHref } from '../subject-terms-link';
import { fileStream, fileWindow, technicalFacts, type FileScope, type ReleaseStream } from './file-model';
import { SubjectLink, type Reading } from './links';
import type { ReleaseDestination, ReleaseLinks } from './model';

export type { FileScope };
type Props = Reading & { files: ReleaseLinks; scope?: FileScope | undefined };
type Visit = Props & { scope: FileScope; viewer?: string | undefined };
type Item = Reading & {
  onVisit?: MouseEventHandler<HTMLAnchorElement> | undefined;
  target: ReleaseDestination;
  peers?: readonly string[] | undefined;
};
type OpenedFile = { id: string; peers: Item['peers']; refreshed?: boolean };
export type FileDecision = (
  target: ReleaseDestination,
  details: NonNullable<ReturnType<typeof technicalFacts>>,
  peers: Item['peers'],
) => ReactNode;
type Editing = { opened?: OpenedFile | undefined; onEdit?: ((file: OpenedFile) => void) | undefined };

export function Evidence({
  row,
  locale,
  label,
}: {
  row: ReleaseDestination['evidence'][number];
  locale: string;
  label?: string;
}) {
  const o = { locale: locale as never };
  if (!row.references.length)
    return (
      <p className="py-1 text-xs text-muted-foreground">
        {label && <span className="sr-only">{label} </span>}
        {m.work_relation_citations_undisclosed({}, o)}
      </p>
    );
  return (
    <NativeDisclosure className="text-muted-foreground" label={label ?? m.release_fidelity_sources({}, o)}>
      <StatementReferenceGroups
        references={row.references}
        locale={locale}
        showPropertyIds={false}
        label={(key) => ({
          text:
            key === 'schema:url'
              ? m.correction_url({}, o)
              : key === 'schema:version'
                ? m.definition_publication_version({}, o)
                : key,
        })}
        value={({ property, value }) => {
          const raw = value.type === 'value' ? value.content : undefined;
          if (property.data_type === 'url') {
            const url = catalogueWebUrl(raw);
            return url && typeof raw === 'string' ? (
              <a href={url.href} className="ui-touch-target text-foreground" rel="noreferrer">
                {raw}
              </a>
            ) : (
              m.candidate_value_unavailable({}, o)
            );
          }
          if (property.data_type !== 'wikibase-item' && typeof raw === 'string') return <bdi>{raw}</bdi>;
          if (isRecord(raw) && typeof raw.text === 'string')
            return <bdi lang={typeof raw.language === 'string' ? raw.language : undefined}>{raw.text}</bdi>;
          return m.candidate_value_unavailable({}, o);
        }}
      />
    </NativeDisclosure>
  );
}

export function FileIdentity({ target, peers, compared, ...reading }: Item & { compared?: boolean }) {
  const o = { locale: reading.locale as never };
  return (
    <div className="min-w-0">
      <SubjectLink destination={target} peers={peers} {...reading} />
      {target.description && (
        <bdi className="block whitespace-pre-line" lang={target.description.lang ?? undefined}>
          {target.description.text}
        </bdi>
      )}
      {compared && !target.description && (
        <p className="text-muted-foreground">{m.software_file_no_description({}, o)}</p>
      )}
      {target.evidence.map((row) => (
        <Evidence key={row.id} row={row} label={m.software_files_sources({}, o)} locale={reading.locale} />
      ))}
    </div>
  );
}

export function Facts({
  details,
  locale,
  compact,
}: {
  details: NonNullable<ReturnType<typeof technicalFacts>>;
  locale: string;
  compact?: boolean;
}) {
  const o = { locale: locale as never };
  return (
    <div className="mt-2 space-y-2 border-s-2 ps-3" data-slot="software-file-technical">
      {details.ambiguous && <p role="status">{m.file_source_ambiguous({}, o)}</p>}
      {!compact && !details.facts.length && <p className="text-muted-foreground">{m.software_file_no_facts({}, o)}</p>}
      <dl className="space-y-2">
        {details.facts.map((row) => (
          <div
            key={row.id}
            className={compact ? 'min-w-0' : 'grid gap-x-4 sm:grid-cols-[minmax(7rem,1fr)_minmax(0,3fr)]'}
          >
            <dt className="text-muted-foreground first-letter:uppercase" lang={row.label.lang ?? undefined}>
              {row.label.text}
            </dt>
            <dd className="min-w-0">
              {row.values.length
                ? row.values.map((value, i) => (
                    <bdi
                      key={i}
                      className={
                        value.startsWith('SHA-256 ') ? 'block break-all font-mono text-xs' : 'block tabular-nums'
                      }
                    >
                      {value}
                    </bdi>
                  ))
                : m.candidate_value_unavailable({}, o)}
              <Evidence row={row} locale={locale} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function useFileFacts(
  scope: FileScope,
  target: ReleaseDestination,
  { locale, realm }: Reading,
  open = true,
  enabled = true,
) {
  const panel = useId();
  const options = subjectPageQuery(target.id, locale, 'overview', realm, scope.requestedReader, scope.board);
  const query = useQuery({
    ...options,
    queryKey: ['software-file', panel, scope.id, String(scope.revision), target.evidence[0]!.id, ...options.queryKey],
    enabled: enabled && open,
    gcTime: 0,
    networkMode: 'always',
    throwOnError: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const busy = open && (query.isPending || query.fetchStatus !== 'idle');
  const result = open && !busy && query.isSuccess ? query.data : undefined;
  const details = result?.kind === 'page' ? technicalFacts(scope, target.id, result.page, locale, realm) : undefined;
  const removed =
    open && !busy && !details && (query.isSuccess || (query.error instanceof PageReadError && !query.error.retryable));
  const retry = open && !busy && !removed && !details;
  return { panel, query, busy, details, removed, retry };
}

/** Choosing a shortlist file opens its technical reading. Other callers expand facts on demand. */
export function FileRow({
  scope,
  target,
  peers,
  onEdit,
  opened,
  onWithdraw,
  decision,
  ...reading
}: Item &
  Editing & {
    scope: FileScope;
    onWithdraw?: (id: string) => void;
    decision?: FileDecision | undefined;
  }) {
  const { locale } = reading;
  const o = { locale: locale as never };
  const [open, setOpen] = useState(!!decision);
  const { panel, query, busy, details, removed, retry } = useFileFacts(scope, target, reading, open, !!decision);
  const action = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const restore = useRef(false);
  useEffect(() => {
    if (removed && restore.current && document.activeElement === document.body)
      status.current?.focus({ preventScroll: true });
  }, [removed]);
  useEffect(() => {
    if (removed) onWithdraw?.(target.id);
  }, [removed, onWithdraw, target.id]);
  if (removed)
    return (
      <p tabIndex={-1} ref={status} role="status" className="py-3 text-muted-foreground">
        {m.software_file_unavailable({}, o)}
      </p>
    );
  const name = [target.label, peers && shortenIdentifier(target.id, peers), target.description?.text]
    .filter(Boolean)
    .join(' · ');
  const lang = target.description?.lang;
  return (
    <>
      <div className="grid min-w-0 items-start gap-x-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          {opened?.refreshed && opened.id === target.id && (
            <p role="status" className="text-xs font-medium">
              {m.software_file_opened({}, o)}
            </p>
          )}
          <FileIdentity target={target} peers={peers} compared {...reading} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 sm:flex-col sm:items-end">
          <Button
            ref={action}
            type="button"
            variant="ghost"
            className="ui-touch-target justify-self-start px-1"
            aria-controls={panel}
            aria-expanded={open}
            onClick={() => {
              restore.current = document.activeElement === action.current;
              if ((!open && !decision) || retry) void query.refetch();
              setOpen(!open || retry);
            }}
          >
            {retry ? m.release_fidelity_reload({}, o) : m.catalogue_file_technical({}, o)}
            <span className="sr-only"> {name}</span>
            <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} />
          </Button>
          {onEdit && (
            <a
              className="ui-touch-target inline-flex min-w-0 max-w-full items-center gap-1 text-sm text-destination hover:underline focus-visible:underline"
              href={fileDescriptionHref(
                catalogueEntries.terms({ id: target.id, label: target.label, locale }).href,
                peers ? 'same-name' : 'file',
                lang,
              )}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onEdit({ id: target.id, peers })}
            >
              {target.description ? m.software_file_description_edit({}, o) : m.software_file_description_add({}, o)}
              {lang && (
                <span className="text-xs text-muted-foreground">
                  · <bdi>{fileDescriptionLanguage(lang, locale)}</bdi>
                </span>
              )}
              <ArrowUpRight aria-hidden className="size-4 shrink-0" />
              <span className="sr-only">
                {' '}
                {name} · {m.catalogue_context_new_tab({}, o)}
              </span>
            </a>
          )}
        </div>
      </div>
      <div hidden={!open} id={panel}>
        {busy && <p role="status">{m.candidate_loading({}, o)}</p>}
        {retry && <p role="status">{m.release_fidelity_related_unreadable({}, o)}</p>}
        {details && <Facts details={details} locale={locale} />}
        {details && decision?.(target, details, peers)}
      </div>
    </>
  );
}

function List({ files, scope, opened, onEdit, ...reading }: Props & Editing) {
  const peers = identityPeers(
    files.targets,
    (t) => t.id,
    (t) => [t.label],
  );
  const o = { locale: reading.locale as never };
  return (
    <>
      <ul className="divide-y divide-border">
        {files.targets.map((target) => (
          <li key={target.id} className="min-w-0 py-2">
            {scope ? (
              <FileRow
                scope={scope}
                target={target}
                peers={peers.get(target.id) ?? (opened?.peers?.includes(target.id) ? opened.peers : undefined)}
                onEdit={onEdit}
                opened={opened}
                {...reading}
              />
            ) : (
              <FileIdentity target={target} peers={peers.get(target.id)} {...reading} />
            )}
          </li>
        ))}
      </ul>
      {files.partial && (
        <p role="status" className="text-muted-foreground">
          {m.release_fidelity_related_unreadable({}, o)}
        </p>
      )}
      {!files.targets.length && !files.partial && !files.browse && (
        <p role="status">{m.subject_relation_empty_page({}, o)}</p>
      )}
    </>
  );
}

function Heading({ files }: Pick<Props, 'files'>) {
  return (
    <h3 lang={files.label.lang ?? undefined} className="text-base font-semibold first-letter:uppercase">
      {files.label.text}
    </h3>
  );
}

export function useFileWindow(
  { scope, viewer, locale, realm }: Pick<Visit, 'scope' | 'viewer' | 'locale' | 'realm'>,
  start?: { resume?: ConnectionWindowResume | undefined },
  stream?: ReleaseStream,
) {
  const [initialPage] = useState(start);
  const cursor = initialPage?.resume?.history[initialPage.resume.index]?.cursor;
  const [visit] = useState(() =>
    createConnectionWindow(
      {
        id: scope.id,
        locale,
        realm,
        context: scope.context.id,
        viewer,
        release: scope.release,
        subjectVersion: { release: scope.release, revision: scope.revision },
        only: 'relations',
      },
      (data, signal) => loadSubjectConnections({ data, signal }),
      initialPage?.resume,
    ),
  );
  const snapshot = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  useEffect(() => {
    visit.activate();
    // Restore the bounded history, then refresh the chosen cursor without requiring its old contents.
    if (initialPage) void visit.load('relations', { stream: fileStream, ...(cursor ? { cursor } : {}) });
    return () => visit.retire(true);
  }, [visit, initialPage, cursor]);
  const busy = snapshot.pending.size > 0;
  const loaded = snapshot.visit && fileWindow(scope, snapshot.visit, realm, stream);
  const page = snapshot.pages?.relations;
  const current = snapshot.visit?.sections.relations?.section;
  const failure = snapshot.failure ?? (current && !current.ok ? current.status : undefined);
  const initial = !snapshot.visit && !snapshot.failure && !busy;
  return { visit, snapshot, busy, loaded, page, failure, initial };
}

export function FilePages({
  page,
  next,
  locale,
  move,
}: {
  page: ReturnType<typeof useFileWindow>['page'];
  next: boolean;
  locale: string;
  move: (direction: 'previous' | 'next' | 'restartGroup') => void;
}) {
  const o = { locale: locale as never };
  return (
    (!!page?.index || next || (page?.page ?? 1) > 1) && (
      <div className="flex flex-wrap items-center gap-2">
        {!page?.index && (page?.page ?? 1) > 1 && (
          <Button type="button" variant="outline" onClick={() => move('restartGroup')}>
            {m.release_fidelity_restart({}, o)}
          </Button>
        )}
        {!!page?.index && (
          <Button type="button" variant="outline" onClick={() => move('previous')}>
            {m.subject_connections_previous({}, o)}
          </Button>
        )}
        <span role="status">{m.subject_connections_page_status({ page: page?.page ?? 1 }, o)}</span>
        {next && (
          <Button type="button" variant="outline" onClick={() => move('next')}>
            {m.subject_connections_next({}, o)}
          </Button>
        )}
      </div>
    )
  );
}

function Comparison({ files, scope, viewer, ...reading }: Visit) {
  const { locale, realm } = reading;
  const o = { locale: locale as never };
  const { visit, snapshot, busy, loaded, page, failure, initial } = useFileWindow({ scope, viewer, locale, realm });
  const [opened, setOpened] = useState<OpenedFile>();
  const canEdit =
    viewer &&
    !realm &&
    !scope.board &&
    scope.context.population.kind === 'global' &&
    scope.context.id === candidateContext;
  const restart = failure === 409 || (!busy && !initial && !loaded && !page?.failed);
  const refresh = () => {
    if (busy) return;
    if (restart) setOpened(undefined);
    else if (opened) setOpened({ ...opened, refreshed: true });
    if (!restart && page?.failed) return void visit.retry('relations');
    // Re-read this cursor without replaying the old page fingerprint after a possible edit.
    const cursor = loaded && page?.history[page.index]?.cursor;
    void visit.load('relations', { stream: fileStream, ...(cursor ? { cursor } : {}) });
  };
  const action = useRef<HTMLButtonElement>(null);
  const list = useId();
  const move = (direction: 'next' | 'previous' | 'restartGroup') => {
    setOpened(undefined);
    action.current?.focus();
    void visit[direction]('relations');
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading files={files} />
        <Button
          ref={action}
          type="button"
          variant="outline"
          className="ui-touch-target h-auto max-w-full py-2 whitespace-normal"
          aria-controls={list}
          aria-disabled={busy}
          onClick={refresh}
        >
          {initial
            ? files.targets.length === 1 && !files.partial && !files.browse
              ? m.software_file_description({}, o)
              : m.software_files_compare({}, o)
            : loaded || busy
              ? m.software_files_refresh({}, o)
              : restart
                ? m.release_fidelity_restart({}, o)
                : m.release_fidelity_reload({}, o)}
        </Button>
      </div>
      <div id={list} aria-busy={busy}>
        {initial ? (
          <List files={files} {...reading} />
        ) : busy ? (
          <p role="status">{m.candidate_loading({}, o)}</p>
        ) : !loaded ? (
          <p role="status">
            {failure === 409 ? m.subject_relation_changed({}, o) : m.subject_relation_unavailable({}, o)}
          </p>
        ) : (
          <>
            {!!loaded.targets.length && (
              <p role="status" className="mt-2 text-muted-foreground">
                {m.software_files_requirements({}, o)}
              </p>
            )}
            {opened && !opened.refreshed && (
              <p role="status" className="mt-2">
                {m.software_file_description_return({}, o)}
              </p>
            )}
            {opened?.refreshed && !loaded.targets.some((target) => target.id === opened.id) && (
              <p role="status" className="mt-2">
                {m.software_file_missing({}, o)}
              </p>
            )}
            <List
              key={snapshot.visit?.sections.relations?.reading}
              files={{ ...files, ...loaded, browse: false }}
              scope={scope}
              onEdit={canEdit ? setOpened : undefined}
              opened={opened}
              {...reading}
            />
            <FilePages page={page} next={loaded.next} locale={locale} move={move} />
          </>
        )}
      </div>
    </>
  );
}

export function useFileViewer(scope: FileScope) {
  const session = useSession();
  const viewer = session.state === 'signed-in' ? (session.subject ?? undefined) : undefined;
  if (
    session.state === 'unknown' ||
    session.state === 'unavailable' ||
    (session.state === 'signed-in' && !viewer) ||
    (scope.requestedReader && scope.requestedReader !== viewer)
  )
    return;
  return { viewer, session };
}

function ScopedFiles({ scope, ...props }: Props & { scope: FileScope }) {
  const admitted = useFileViewer(scope);
  if (!admitted && !props.files.targets.length && !props.files.partial) return null;
  if (!admitted)
    return (
      <>
        <Heading files={props.files} />
        <List {...props} />
      </>
    );
  const { viewer, session } = admitted;
  return (
    <Comparison
      key={JSON.stringify([scope, props.realm, props.locale, viewer, session.state, session.csrfToken])}
      scope={scope}
      viewer={viewer}
      {...props}
    />
  );
}

export function ReleaseFiles({ scope, ...props }: Props) {
  if (!scope && !props.files.targets.length && !props.files.partial) return null;
  return (
    <section data-slot="software-release-files" className="mt-4 min-w-0 border-t pt-4 wrap-anywhere">
      {scope ? (
        <ScopedFiles scope={scope} {...props} />
      ) : (
        <>
          <Heading files={props.files} />
          <List {...props} />
        </>
      )}
    </section>
  );
}
