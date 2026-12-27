import { useState, type ReactNode } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { identityPeers } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { DisclosureLabels } from '@rezics/ui/native-disclosure';
import { ArrowRight, ChevronDown, Globe, History, LockKeyhole } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { staffHref } from '../../staff/address';
import { StaffLink } from '../../staff/navigation';
import { useStaffDuty } from '../../staff/workspace';
import type { CurrentExposure } from './data';
import { exposureGroupName } from './groups';

type Group = Extract<CurrentExposure, { status: 'available' }>['exposureGroups'][number];

function observationTime(at: string) {
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return at;
  return new Intl.DateTimeFormat(getLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  }).format(date);
}

function TesterGrants() {
  return (
    <a
      className="ui-control inline-flex items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-ring"
      href={localizeHref(`/access/${PAGE_GLOBAL_CONTEXT}`)}
    >
      {m.exposure_grants_link()}
      <ArrowRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
    </a>
  );
}

export function matchingExposureNames(groups: readonly string[]) {
  return identityPeers(
    groups,
    (group) => group,
    (group) => [exposureGroupName(group)],
  );
}

export function Availability({
  rows,
  paged,
  readOnly,
  busy,
  actions,
  review,
}: {
  rows: Group[];
  paged: boolean;
  readOnly: boolean;
  busy: boolean;
  actions(row: Group, name: string): ReactNode;
  review(group: string): ReactNode;
}) {
  const [source, setSource] = useState(false);
  const audit = useStaffDuty('audit');
  const at = rows[0]?.at;
  if (!at)
    return (
      <>
        <p role="status">{m.exposure_no_visible_groups()}</p>
        <TesterGrants />
      </>
    );
  const peers = rows.map(({ group }) => group);
  // A translated label and an unfamiliar ID can produce the same visible name.
  const byName = matchingExposureNames(peers);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {paged && <span>{m.exposure_groups()}</span>}
        {readOnly && (
          <span role="status" className="font-medium">
            {m.exposure_actions_unavailable()}
          </span>
        )}
        <p className="text-muted-foreground">
          {m.exposure_observed_at()}{' '}
          <time dateTime={at} className="tabular-nums">
            {observationTime(at)}
          </time>
        </p>
        <Button
          type="button"
          variant="ghost"
          className="ui-control gap-1 px-1 text-muted-foreground"
          aria-expanded={source}
          onClick={() => setSource(!source)}
        >
          <DisclosureLabels moreLabel={m.exposure_show_source()} lessLabel={m.exposure_hide_source()} />
          <ChevronDown aria-hidden className={source ? 'rotate-180' : ''} />
        </Button>
        {source && (
          <code dir="ltr" className="basis-full select-all">
            {at}
          </code>
        )}
      </div>
      {[false, true].map((open) => {
        const members = rows.filter((row) => row.open === open);
        if (!members.length) return null;
        const Icon = open ? Globe : LockKeyhole;
        const heading = open ? 'exposure-public' : 'exposure-closed';
        return (
          <section key={heading} className="space-y-2">
            <h2
              id={heading}
              className="sticky top-(--shell-header-height) z-10 flex items-center gap-2 bg-background py-1 text-lg font-semibold"
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              {open ? m.exposure_state_open() : m.exposure_state_closed()}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
              <p>{open ? m.exposure_grants_help() : m.exposure_closed_help()}</p>
              {!open && <TesterGrants />}
            </div>
            <ul
              aria-labelledby={heading}
              aria-busy={busy}
              className="min-w-0 divide-y border-y [&_a]:scroll-mt-32 [&_button]:scroll-mt-32"
            >
              {members.map((row) => {
                const { group } = row;
                const label = exposureGroupName(group);
                const ambiguous = byName.has(group);
                const name = <bdi>{label}</bdi>;
                return (
                  <li key={group} className="min-w-0">
                    <div className="grid min-w-0 items-center gap-x-5 gap-y-1 py-2 @xl:grid-cols-[minmax(0,1fr)_auto]">
                      <div className="min-w-0">
                        <h3 className="font-semibold">
                          {audit ? (
                            <StaffLink
                              href={staffHref({ view: 'audit', targetId: group })}
                              className="ui-control inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-sm hover:underline focus-visible:outline-ring"
                            >
                              {name}
                              <span className="inline-flex items-center gap-1 text-sm font-normal text-muted-foreground">
                                <History aria-hidden className="size-4 shrink-0" />
                                {m.staff_nav_audit()}
                              </span>
                            </StaffLink>
                          ) : (
                            name
                          )}
                        </h3>
                        {(source || ambiguous) && (
                          <ResourceIdentifier value={group} peers={peers} label={label} full={source} />
                        )}
                      </div>
                      {actions(row, ambiguous ? label + ' · ' + group : label)}
                    </div>
                    {review(group)}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {rows.every((row) => row.open) && <TesterGrants />}
    </>
  );
}
