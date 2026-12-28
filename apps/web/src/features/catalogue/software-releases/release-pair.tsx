import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ChevronRight } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode, type MouseEventHandler } from 'react';
import { m } from '../../../paraglide/messages.js';
import { browserSessionOwner } from '../../../session/browser-state';
import { ReadingDate } from '../../pages/reading-date';
import { subjectPageQuery } from '../../pages/subject-queries';
import { fileStream, pairedRelease } from './file-model';
import type { FileScope } from './file-scope';
import { type FileDecision, FilePages, FileRow, useFileWindow, useFileViewer, Evidence } from './files';
import type { ReleaseDestination, SoftwareDestination } from './model';
import { usePairVisit, type PairVisit, type ReleaseChoice } from './navigation';

type Row = { release: SoftwareDestination; statement: string; label: ReactNode; reference: string | undefined };
type Props = {
  application: FileScope | undefined;
  rows: Row[];
  visit: PairVisit | undefined;
  locale: string;
  realm: string | undefined;
  returnTo: string;
  children: ReactNode;
};
type Scope = Pick<Props, 'locale' | 'realm' | 'returnTo'> & {
  application: FileScope;
  viewer: string | undefined;
};
type Side = Scope & {
  choice: ReleaseChoice;
  select: (file: ReleaseChoice['file']) => void;
  open: MouseEventHandler<HTMLAnchorElement>;
  restore: boolean;
  reference: string | undefined;
};
const action = 'ui-touch-target h-auto max-w-full whitespace-normal px-2';
const target =
  'ui-touch-target flex w-full items-center gap-2 rounded-sm py-3 text-start hover:bg-muted focus-visible:outline-2';

export function FileChoice({
  decision,
  review,
  scope,
  choice,
  locale,
  realm,
  returnTo,
  viewer,
  select,
  open,
  restore,
}: Pick<Side, 'locale' | 'realm' | 'returnTo' | 'viewer' | 'select' | 'restore'> & {
  choice: Pick<ReleaseChoice, 'file'>;
  scope: FileScope;
  open?: Side['open'];
  decision?: FileDecision;
  review?:
    | ((selected: ReleaseDestination, page: ReleaseDestination[], withdraw: (id: string) => void) => ReactNode)
    | undefined;
}) {
  const o = { locale: locale as never };
  const { visit, initial, busy, loaded, page, failure } = useFileWindow(
    { scope, locale, realm, viewer },
    { resume: choice.file?.resume },
  );
  const container = useRef<HTMLDivElement>(null);
  const focus = useRef(restore);
  const [withdrawn, setWithdrawn] = useState<ReadonlySet<string>>(() => new Set());
  const file = choice.file;
  const withdraw = useCallback(
    (id: string) => {
      if (id === file?.id) focus.current = true;
      setWithdrawn((previous) => (previous.has(id) ? previous : new Set(previous).add(id)));
    },
    [file?.id],
  );
  const selected =
    file &&
    !withdrawn.has(file.id) &&
    loaded?.targets.find((item) => item.id === file.id && item.evidence.some((row) => row.id === file.statement));
  useLayoutEffect(() => {
    const root = container.current;
    if (!root || !focus.current || initial || busy) return;
    focus.current = false;
    const doc = root.ownerDocument;
    if (
      (decision && doc.activeElement === root.closest('[role=dialog]')) ||
      doc.activeElement === doc.body ||
      doc.activeElement === doc.documentElement ||
      doc.activeElement?.id === 'main-content'
    ) {
      (
        root.querySelector<HTMLElement>(selected ? (review ? 'h4' : 'a[href]') : file ? '[role=status]' : 'button') ??
        root
      ).focus();
    }
  }, [busy, initial, selected]);
  const move = (direction: 'next' | 'previous' | 'restartGroup') => {
    focus.current = true;
    select(undefined);
    void visit[direction]('relations');
  };
  const peers = identityPeers(
    loaded?.targets ?? [],
    (item) => item.id,
    (item) => [item.label],
  );
  return (
    <div tabIndex={-1} ref={container} className="min-w-0" aria-busy={busy}>
      {initial || busy ? (
        <p role="status">{m.candidate_loading({}, o)}</p>
      ) : !loaded ? (
        <>
          <p role="status">
            {failure === 409 ? m.subject_relation_changed({}, o) : m.subject_relation_unavailable({}, o)}
          </p>
          <Button
            type="button"
            variant="outline"
            className={action}
            onClick={() => {
              focus.current = true;
              if (failure === 409) {
                select(undefined);
                void visit.load('relations', { stream: fileStream });
              } else if (page?.failed) void visit.retry('relations');
              else {
                const cursor = file?.resume.history[file.resume.index]?.cursor;
                void visit.load('relations', { stream: fileStream, ...(cursor ? { cursor } : {}) });
              }
            }}
          >
            {failure === 409 ? m.release_fidelity_restart({}, o) : m.release_fidelity_reload({}, o)}
          </Button>
        </>
      ) : selected ? (
        <>
          {review ? (
            review(selected, loaded.targets, withdraw)
          ) : (
            <FileRow
              decision={decision}
              key={selected.id}
              scope={scope}
              locale={locale}
              realm={realm}
              returnTo={returnTo}
              target={selected}
              peers={peers.get(selected.id)}
              onVisit={open}
              onWithdraw={withdraw}
            />
          )}
          <Button
            className={decision ? 'ui-control-sm' : action}
            variant="outline"
            type="button"
            onClick={() => {
              focus.current = true;
              select(undefined);
            }}
          >
            {m.software_pair_change_file({}, o)}
          </Button>
        </>
      ) : (
        <>
          {file && (
            <p role="status" tabIndex={-1}>
              {withdrawn.has(file.id)
                ? m.software_file_unavailable({}, o)
                : decision
                  ? m.software_choice_changed({}, o)
                  : m.software_file_missing({}, o)}
            </p>
          )}
          <p className="text-sm text-muted-foreground">{m.software_pair_pick_file({}, o)}</p>
          <ul className="divide-y divide-border">
            {loaded.targets.map((item) => {
              if (withdrawn.has(item.id)) return null;
              const names = peers.get(item.id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={target}
                    onClick={() => {
                      if (!page) return;
                      focus.current = true;
                      select({
                        id: item.id,
                        statement: item.evidence[0]!.id,
                        resume: { group: 'relations', stream: page.stream, history: page.history, index: page.index },
                      });
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <bdi className="font-medium text-primary" lang={item.lang}>
                        {item.label}
                      </bdi>
                      {names && (
                        <bdi className="ms-1 font-mono text-xs text-muted-foreground">
                          {shortenIdentifier(item.id, names)}
                        </bdi>
                      )}
                      {item.description ? (
                        <bdi className="block whitespace-pre-line" lang={item.description.lang ?? undefined}>
                          {item.description.text}
                        </bdi>
                      ) : (
                        <span className="block text-muted-foreground">{m.software_file_no_description({}, o)}</span>
                      )}
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                  </button>
                </li>
              );
            })}
          </ul>
          {loaded.partial && <p role="status">{m.release_fidelity_related_unreadable({}, o)}</p>}
          {!loaded.partial && !loaded.targets.length && <p role="status">{m.subject_relation_empty_page({}, o)}</p>}
          {decision && !page?.index && (page?.page ?? 1) > 1 && (
            <Button
              type="button"
              className="ui-control-sm"
              variant="outline"
              onClick={() => {
                focus.current = true;
                select(undefined);
                void visit.load('relations', { stream: fileStream });
              }}
            >
              {m.release_fidelity_restart({}, o)}
            </Button>
          )}
          <FilePages page={page} next={loaded.next} locale={locale} move={move} />
        </>
      )}
    </div>
  );
}

function ReleaseColumn(props: Side) {
  const { choice, application, locale, realm } = props;
  const o = { locale: locale as never };
  const instance = useId();
  const options = subjectPageQuery(
    choice.id,
    locale,
    'overview',
    realm,
    application.requestedReader,
    application.board,
  );
  const query = useQuery({
    ...options,
    queryKey: ['software-release-comparison', instance, choice.membership, ...options.queryKey],
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    throwOnError: false,
  });
  if (query.isPending || query.isFetching) return <p role="status">{m.candidate_loading({}, o)}</p>;
  const current = query.isSuccess && query.data.kind === 'page' && pairedRelease(query.data.page, props);
  if (!current)
    return (
      <>
        <p role="status">{m.software_pair_unavailable({}, o)}</p>
        <Button className={action} type="button" variant="outline" onClick={() => void query.refetch()}>
          {m.release_fidelity_reload({}, o)}
        </Button>
      </>
    );
  return (
    <div className="space-y-1" role="group" aria-labelledby={instance}>
      <h3 id={instance} className="flex flex-wrap items-baseline gap-x-2 font-medium">
        {current.version && <bdi className="text-lg font-semibold">{current.version}</bdi>}
        <bdi>{current.title}</bdi>
        {props.reference && <bdi className="font-mono text-xs text-muted-foreground">{props.reference}</bdi>}
      </h3>
      {current.date && <ReadingDate value={current.date.value} locale={locale} />}
      {current.version && current.versionSource && (
        <Evidence row={current.versionSource} label={m.software_pair_version_sources({}, o)} locale={locale} />
      )}
      {current.files ? (
        <FileChoice {...props} scope={current.scope} />
      ) : (
        <p role="status">{m.subject_relation_empty_page({}, o)}</p>
      )}
    </div>
  );
}

function Comparison({
  rows,
  application,
  viewer,
  locale,
  realm,
  returnTo,
  owner,
  visit,
  children,
}: Props & Scope & { owner: string }) {
  const o = { locale: locale as never };
  const [state, setState] = useState<'closed' | 'picker' | 'pair'>(visit ? 'pair' : 'closed');
  const [choices, setChoices] = useState<ReleaseChoice[]>(visit?.choices ?? []);
  const [changing, setChanging] = useState<number>();
  const [restore, setRestore] = useState(visit?.focus);
  const open = usePairVisit(returnTo);
  const root = useRef<HTMLDivElement>(null);
  const focus = useRef<'main' | number | undefined>(undefined);
  useLayoutEffect(() => {
    const pending = focus.current;
    if (pending === undefined) return;
    focus.current = undefined;
    const host = root.current;
    const change =
      typeof pending === 'number' && changing === undefined
        ? host?.querySelector<HTMLElement>('[data-change-release="' + pending + '"]')
        : undefined;
    const picker = host?.querySelector<HTMLElement>(
      '[data-pair-picker] button:not(:disabled), [data-pair-picker] [role=checkbox]',
    );
    (change ?? picker ?? host?.querySelector<HTMLElement>('[data-pair-focus]') ?? host)?.focus();
  }, [state, changing]);
  const move = (mode: typeof state) => {
    focus.current = 'main';
    setRestore(undefined);
    setChanging(undefined);
    setState(mode);
    if (mode === 'closed') setChoices([]);
  };
  function replace(index: number, choice: ReleaseChoice) {
    setRestore(undefined);
    setChoices((previous) => previous.map((item, i) => (index === i ? choice : item)));
  }
  const canChange = rows.some((row) => !choices.some((choice) => choice.id === row.release.id));
  const picker = (index?: number) => (
    <ul className="divide-y divide-border" data-pair-picker>
      {rows.map(({ release, statement, label }) => {
        const checked = choices.some((item) => item.id === release.id);
        if (index !== undefined && checked) return null;
        const value = { id: release.id, membership: statement };
        return (
          <li key={statement}>
            {index === undefined ? (
              <label className={target}>
                <Checkbox
                  checked={checked}
                  disabled={!checked && choices.length >= 2}
                  onCheckedChange={() =>
                    setChoices((previous) =>
                      checked ? previous.filter((item) => item.id !== release.id) : [...previous, value],
                    )
                  }
                />
                {label}
              </label>
            ) : (
              <button
                className={target}
                type="button"
                onClick={() => {
                  replace(index, value);
                  focus.current = index;
                  setChanging(undefined);
                }}
              >
                {label}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <div ref={root} tabIndex={-1} className="min-w-0 space-y-2 wrap-anywhere">
      {state === 'closed' ? (
        <>
          <Button data-pair-focus type="button" variant="outline" className={action} onClick={() => move('picker')}>
            {m.software_pair_start({}, o)}
          </Button>
          {children}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 tabIndex={-1} data-pair-focus className="font-semibold">
              {state === 'picker' ? m.software_pair_pick({}, o) : m.software_pair_start({}, o)}
            </h2>
            <Button type="button" className={action} variant="ghost" onClick={() => move('closed')}>
              {state === 'picker' ? m.action_cancel({}, o) : m.software_history_return({}, o)}
            </Button>
          </div>
          {state === 'picker' ? (
            <>
              {picker()}
              <Button className={action} type="button" disabled={choices.length !== 2} onClick={() => move('pair')}>
                {m.software_files_compare({}, o)} ({choices.length}/2)
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{m.software_files_requirements({}, o)}</p>
              <div
                data-slot="software-release-pair"
                className={
                  'grid gap-4 text-sm sm:grid-cols-2 ' +
                  (changing === undefined && choices.every((c) => c.file) ? 'grid-cols-2' : '')
                }
              >
                {choices.map((choice, index) => {
                  const present = rows.find(
                    (row) => row.release.id === choice.id && row.statement === choice.membership,
                  );
                  return (
                    <section key={index} className="min-w-0 space-y-1 border-t pt-2">
                      {canChange && (
                        <Button
                          data-change-release={index}
                          aria-expanded={changing === index}
                          type="button"
                          variant="ghost"
                          className={action}
                          onClick={() => {
                            focus.current = index;
                            setChanging(changing === index ? undefined : index);
                          }}
                        >
                          {changing === index ? m.action_cancel({}, o) : m.software_pair_change_release({}, o)}
                        </Button>
                      )}
                      {changing === index && picker(index)}
                      {!present ? (
                        <p role="status">{m.software_history_changed({}, o)}</p>
                      ) : (
                        <ReleaseColumn
                          key={choice.membership}
                          application={application}
                          reference={present.reference}
                          choice={choice}
                          viewer={viewer}
                          locale={locale}
                          realm={realm}
                          returnTo={returnTo}
                          restore={index === restore}
                          select={(file) => replace(index, { ...choice, file })}
                          open={(event) => open(event, { owner, choices, focus: index })}
                        />
                      )}
                    </section>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function ReleasePair(props: Props) {
  return props.application ? <ScopedPair {...props} application={props.application} /> : props.children;
}

function ScopedPair(props: Props & { application: FileScope }) {
  const { application, rows, realm, locale, visit, children } = props;
  const admitted = useFileViewer(application);
  if (application.board || !admitted) return children;
  const { viewer } = admitted;
  const owner = JSON.stringify([
    application.id,
    application.release,
    application.context,
    application.requestedReader,
    application.reader,
    locale,
    realm,
    viewer,
    browserSessionOwner.getSnapshot().revision,
  ]);
  const previous = visit?.owner === owner ? visit : undefined;
  const unique = rows.filter((row, index) => rows.findIndex((item) => item.release.id === row.release.id) === index);
  if (unique.length < 2 && !previous) return children;
  return (
    <Comparison
      {...props}
      key={JSON.stringify([owner, !!previous])}
      application={application}
      rows={unique}
      viewer={viewer}
      owner={owner}
      visit={previous}
    />
  );
}
