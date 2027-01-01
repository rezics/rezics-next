import { useId, useState, type ReactNode } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { identityPeers } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { DisclosureLabels } from '@rezics/ui/native-disclosure';
import { ArrowRight, ChevronDown, ExternalLink, Globe, History, KeyRound, LockKeyhole } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { staffHref } from '../../staff/address';
import { StaffLink } from '../../staff/navigation';
import { useStaffDuty } from '../../staff/workspace';
import type { CurrentExposure } from './data';
import { exposureGroupName } from './groups';

export type Group = Extract<CurrentExposure, { status: 'available' }>['exposureGroups'][number];

export function observationTime(at: string) {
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

function ResourceGrants() {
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

function GrantDirections({ admin, adminHref }: { admin: boolean; adminHref: string | undefined }) {
  return (
    <div className="space-y-2 text-sm text-muted-foreground">
      <p>{m.exposure_grant_only_help()}</p>
      <div className={admin ? 'grid gap-x-6 gap-y-1 @xl:grid-cols-2' : undefined}>
        {admin && (
          <div>
            {adminHref ? (
              <a
                className="ui-control inline-flex items-center gap-1 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-ring"
                href={adminHref}
                referrerPolicy="no-referrer"
              >
                {m.exposure_admin_link()}
                <ExternalLink aria-hidden className="size-4 shrink-0" />
              </a>
            ) : (
              <p className="font-medium text-foreground">{m.exposure_admin_path()}</p>
            )}
            <p>{m.exposure_admin_help()}</p>
          </div>
        )}
        <div>
          <ResourceGrants />
          <p>{m.exposure_resource_help({ account: m.access_account(), permission: m.access_direct_action() })}</p>
        </div>
      </div>
    </div>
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
  adminHref,
  paged,
  readOnly,
  busy,
  actions,
  review,
}: {
  rows: Group[];
  adminHref: string | undefined;
  paged: boolean;
  readOnly: boolean;
  busy: boolean;
  actions(row: Group, name: string): ReactNode;
  review(group: string): ReactNode;
}) {
  const observed = useId();
  const [source, setSource] = useState(false);
  const audit = useStaffDuty('audit');
  const at = rows[0]?.at;
  if (!at)
    return (
      <>
        <p role="status">{m.exposure_no_visible_groups()}</p>
        <ResourceGrants />
      </>
    );
  const peers = rows.map(({ group }) => group);
  // A translated label and an unfamiliar ID can produce the same visible name.
  const byName = matchingExposureNames(peers);
  const direct = rows.filter((row) => row.grantOnly === true);
  const admin = direct.some(({ group }) =>
    [
      'realm_book_labels',
      'realm_discussion_classification',
      'platform_agent',
      'economy',
      'interactive_post_read',
      'interactive_post_run',
      'interactive_post_author',
      'interactive_post_review',
    ].includes(group),
  );
  const sections = [
    {
      heading: 'exposure-closed',
      title: m.exposure_state_closed(),
      help: (
        <div className="flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
          <p>{m.exposure_closed_help()}</p>
          {!direct.length && <ResourceGrants />}
        </div>
      ),
      Icon: LockKeyhole,
      members: rows.filter((row) => row.grantOnly === false && !row.open),
    },
    {
      heading: 'exposure-grants',
      title: m.exposure_state_grant_only(),
      help: <GrantDirections admin={admin} adminHref={adminHref} />,
      Icon: KeyRound,
      members: direct,
    },
    {
      heading: 'exposure-public',
      title: m.exposure_state_open(),
      help: <p className="text-sm text-muted-foreground">{m.exposure_grants_help()}</p>,
      Icon: Globe,
      members: rows.filter((row) => row.grantOnly === false && row.open),
    },
  ];
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm empty:hidden">
        {paged && <span>{m.exposure_groups()}</span>}
        {readOnly && (
          <span role="status" className="font-medium">
            {m.exposure_actions_unavailable()}
          </span>
        )}
      </div>
      <div className="min-w-0 text-sm">
        <Button
          type="button"
          variant="ghost"
          className="ui-control w-full flex-wrap justify-start gap-2 px-1 text-start text-muted-foreground"
          aria-label={source ? m.exposure_hide_source() : m.exposure_show_source()}
          aria-describedby={observed}
          aria-expanded={source}
          onClick={() => setSource(!source)}
        >
          <span id={observed}>
            {m.exposure_observed_at()}{' '}
            <time dateTime={at} className="tabular-nums">
              {observationTime(at)}
            </time>
          </span>
          <DisclosureLabels moreLabel={m.exposure_show_source()} lessLabel={m.exposure_hide_source()} />
          <ChevronDown aria-hidden className={source ? 'rotate-180' : ''} />
        </Button>
        {source && (
          <code dir="ltr" className="block select-all">
            {at}
          </code>
        )}
      </div>
      {sections.map(({ heading, title, help, Icon, members }) => {
        if (!members.length) return null;
        return (
          <section key={heading} className="space-y-2">
            <h2
              id={heading}
              className="sticky top-(--shell-header-height) z-10 flex items-center gap-2 bg-background py-1 text-lg font-semibold"
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              {title}
            </h2>
            {help}
            <ul
              aria-labelledby={heading}
              aria-busy={busy}
              className="min-w-0 divide-y border-y [&_a]:scroll-mt-32 [&_button]:scroll-mt-32 [&_button]:scroll-mb-24"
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
                        {group === 'realm_discussion_directory' && (
                          <p className="max-w-prose text-sm text-muted-foreground">{m.exposure_directory_help()}</p>
                        )}
                        {(source || ambiguous) && (
                          <ResourceIdentifier value={group} peers={peers} label={label} full={source} />
                        )}
                      </div>
                      {row.grantOnly === false && actions(row, ambiguous ? label + ' · ' + group : label)}
                    </div>
                    {review(group)}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {rows.every((row) => row.open) && <ResourceGrants />}
    </>
  );
}
