import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import type { SubjectRead } from '@rezics/client';
import { pickText } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../../../paraglide/messages.js';
import { firstCursorPage, nextCursorPage, type CursorPage } from '../../../../search/visited-pages';
import { subjectHref } from '../../../../subject/subject-href';
import type { GameSlot, PackageEvidence } from '../../game-content-visit';
import { PackageChoices, Sources } from './package-choice';
import { loadGameContent } from '../actions';
import { packageRequirement, packageRequirementsAdmitted, type GameDefinitions } from '../contents';
import { gameOrigin, gameReturnAt, gameVisit, useGameReturnFocus } from './navigation';

type Props = {
  subject: SubjectRead['subject'];
  definitions: GameDefinitions;
  locale: string;
  realm?: string | undefined;
  visitHref?: string | undefined;
  current: () => boolean;
  version: string | undefined;
  versionSources: URL[];
};

export function ReleasePackages(props: Props) {
  const { definitions, subject, locale, visitHref } = props;
  const returning = gameReturnAt(visitHref);
  const [open, setOpen] = useState(returning?.group === 'package');
  const [restore, setRestore] = useState(true);
  if (!packageRequirementsAdmitted(definitions, subject.type)) return null;
  return (
    <details
      data-slot="game-release-packages"
      className="min-w-0 border-y border-border text-sm wrap-anywhere"
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) setRestore(false);
      }}
    >
      <NativeDisclosureSummary className="min-h-11 py-3 font-semibold">
        {m.game_reader_packages({}, { locale: locale as never })}
      </NativeDisclosureSummary>
      {open && <PackageWindow {...props} restore={restore} />}
    </details>
  );
}

function PackageWindow({
  subject,
  definitions,
  locale,
  realm,
  visitHref,
  current,
  version,
  versionSources,
  restore,
}: Props & { restore: boolean }) {
  const o = { locale: locale as never };
  const { id, context } = subject;
  const returning = gameReturnAt(visitHref);
  const slot = restore && returning?.group === 'package' ? returning : undefined;
  const origin = gameOrigin({ id, context, label: pickText(subject.labels, locale).text }, locale, realm, visitHref);
  const instance = useId();
  const section = useRef<HTMLDivElement>(null);
  const [choices, setChoices] = useState<GameSlot[]>(() =>
    slot?.compare ? [slot, slot.compare] : slot?.evidence ? [slot] : [],
  );
  const [opened, setOpened] = useState<PackageEvidence[]>(() => (slot?.evidence ? [slot.evidence] : []));
  const [restoring, setRestoring] = useState(!!slot);
  function choose(next: GameSlot[]) {
    if (!current()) return;
    setRestoring(false);
    setOpened((entries) => entries.filter(({ holder }) => next.some((item) => item.holder === holder)));
    setChoices(next);
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: 'start' });
  }
  const [history, setHistory] = useState(() => firstCursorPage(slot?.cursor));
  const cursor = history.at(-1)!.cursor;
  const query = useQuery({
    queryKey: ['game-packages', instance, id, context, locale, cursor],
    queryFn: ({ signal }) =>
      loadGameContent({ data: { id, context, group: 'packages', ...(cursor ? { cursor } : {}) }, signal }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const page = query.isSuccess && !query.isFetching && query.data.ok ? query.data : undefined;
  const rows =
    page?.rows.flatMap(({ summary, statement, requirement }) =>
      summary?.label && requirement && definitions.types[summary.type]?.properties.includes(packageRequirement)
        ? [{ holder: summary.id, label: summary.label, requirement, statement }]
        : [],
    ) ?? [];
  const match =
    slot && slot.cursor === cursor
      ? rows.find((row) => row.holder === slot.holder && row.statement === slot.statement)
      : undefined;
  const ref = useGameReturnFocus(restoring && !!match && !choices.length);
  const available = rows.filter(
    (row) => !choices.some((item) => item.holder === row.holder && item.statement === row.statement),
  );
  const next = page?.next;
  const forward = next ? nextCursorPage(history, next) : undefined;
  const restart = next && !forward;
  function turn(pages: CursorPage[]) {
    if (!current()) return;
    setRestoring(false);
    setHistory(pages);
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: 'nearest' });
  }
  return (
    <div
      ref={section}
      tabIndex={-1}
      className="@container min-w-0 scroll-mt-24 space-y-2 pb-3 md:scroll-mt-64"
      aria-busy={query.isFetching}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-4">
        <p className="font-medium">
          {m.game_reader_external_version({}, o)} <bdi>{version || m.asset_versions_missing({}, o)}</bdi>
        </p>
        <Sources
          title={m.game_reader_external_version({}, o)}
          urls={versionSources.map((source) => source.href)}
          locale={locale}
        />
      </div>
      {query.isFetching ? (
        <p role="status">{m.candidate_loading({}, o)}</p>
      ) : !page ? (
        <div role="alert" className="space-y-2">
          <p>{m.subject_relation_unavailable({}, o)}</p>
          <Button
            variant="outline"
            onClick={() => {
              if (!current()) return;
              section.current?.focus({ preventScroll: true });
              void query.refetch();
            }}
          >
            {m.album_tracks_retry({}, o)}
          </Button>
        </div>
      ) : rows.length || choices.length ? (
        <>
          <p className="text-muted-foreground">
            {choices.length ? m.game_reader_package_evidence({}, o) : m.game_reader_packages_scope({}, o)}
          </p>
          {choices.length > 0 && (
            <PackageChoices
              choices={choices}
              base={{ id, context }}
              version={page.caughtUp && versionSources.length ? version : undefined}
              opened={opened}
              inspect={(entries) => {
                if (!current()) return;
                setRestoring(false);
                setOpened(entries);
              }}
              locale={locale}
              realm={realm}
              origin={origin}
              definitions={definitions}
              digest={subject.release}
              current={current}
              returning={restoring ? match?.holder : undefined}
              remove={(item) => choose(choices.filter((other) => other !== item))}
            />
          )}
          {choices.length === 1 && (available.length > 0 || next || cursor) && (
            <p role="status" className="text-muted-foreground">
              {m.game_reader_package_next({}, o)}
            </p>
          )}
          {rows.length === 0 && page.caughtUp && <p role="status">{m.game_reader_packages_empty({}, o)}</p>}
          <ul className="divide-y divide-border border-t border-border empty:hidden">
            {available.map((row) => {
              const { holder, label, requirement } = row;
              const href = gameVisit(
                subjectHref({ id: holder, label: label.value }, locale).href,
                origin,
                locale,
                realm,
                {
                  group: 'package',
                  holder,
                  statement: row.statement,
                  ...(cursor ? { cursor } : {}),
                },
              );
              return (
                <li
                  key={holder + row.statement}
                  className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-2"
                >
                  <a
                    href={href}
                    lang={label.language}
                    ref={row === match ? ref : undefined}
                    className="ui-touch-target inline-flex min-h-10 min-w-0 items-center justify-self-start text-balance font-semibold text-destination underline underline-offset-4"
                  >
                    {label.value}
                  </a>
                  {requirement.digest === subject.release &&
                    choices.length < 2 &&
                    !choices.some((item) => item.holder === holder) && (
                      <Button
                        variant="outline"
                        aria-label={m.game_reader_package_compare({}, o) + ' · ' + label.value}
                        onClick={() =>
                          choose([...choices, { holder, statement: row.statement, ...(cursor ? { cursor } : {}) }])
                        }
                      >
                        {m.game_reader_package_compare({}, o)}
                      </Button>
                    )}
                  <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-5">
                    <p className="min-w-0">
                      {requirement.versions.length ? (
                        <>
                          {m.game_reader_required_version({}, o)}{' '}
                          <bdi className="font-medium">{requirement.versions.join(' · ')}</bdi>
                        </>
                      ) : (
                        m.game_reader_version_unspecified({}, o)
                      )}
                    </p>
                    <Sources title={label.value} urls={requirement.sources} locale={locale} />
                  </div>
                  {requirement.digest !== subject.release && (
                    <p className="col-span-2 text-muted-foreground">{m.release_fidelity_historical({}, o)}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : page.caughtUp ? (
        <p role="status">{m.game_reader_packages_empty({}, o)}</p>
      ) : null}
      {page && (!page.caughtUp || restart) && <p role="status">{m.game_reader_packages_partial({}, o)}</p>}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {history.length > 1 && (
          <Button variant="outline" onClick={() => turn(history.slice(0, -1))}>
            {m.album_tracks_previous({}, o)}
          </Button>
        )}
        {cursor && (history[0]?.cursor || restart || !page) && (
          <Button variant="outline" onClick={() => turn(firstCursorPage())}>
            {m.asset_versions_first({}, o)}
          </Button>
        )}
        {forward && (
          <Button variant="outline" onClick={() => turn(forward)}>
            {m.work_parts_more({}, o)}
          </Button>
        )}
      </div>
    </div>
  );
}
