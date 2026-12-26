import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { routedId } from '../../accounts/resource-access/data';
import { rolePresentation } from '../../accounts/resource-access/permission-presentation';
import { exposureGroupName } from '../../platform/exposure/groups';
import { StaffLink } from '../navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { staffHref } from '../address';
import { useStaffDuty, useStaffWorkspace } from '../workspace';
import type { Activity } from './data';
import { actions, icons, results } from './labels';

const linkClass = 'rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-ring';
const account = (id: string) => staffHref({ view: 'accounts', q: id });

function Reference({
  id,
  handle,
  href,
  group,
  peers,
}: {
  id: string;
  handle: string | null;
  href: string | null;
  group?: boolean;
  peers: readonly string[];
}) {
  const label = group
    ? exposureGroupName(id)
    : handle
      ? `@${handle}`
      : id === 'active_accounts'
        ? m.access_active_accounts()
        : id;
  const reference = label === id && (id.startsWith('sha256:') || routedId(id));
  if (reference && !href) return <ResourceIdentifier value={id} peers={peers} />;
  const text = (
    <bdi className={reference ? 'font-mono text-xs' : 'font-medium'}>
      {reference ? shortenIdentifier(id, peers) : label}
    </bdi>
  );
  return href ? (
    <StaffLink className={linkClass} href={href}>
      {text}
    </StaffLink>
  ) : (
    text
  );
}

function ChangeDetails({ item, review }: { item: Activity; review: boolean }) {
  return (
    <details className="mt-1 min-w-0">
      <NativeDisclosureSummary className="w-fit text-sm text-muted-foreground hover:text-foreground">
        {m.staff_audit_details()}
      </NativeDisclosureSummary>
      <dl className="mt-2 grid gap-2 border-s-2 ps-3 text-sm">
        {item.reason && (
          <div>
            <dt className="text-muted-foreground">{m.av_reason()}</dt>
            <dd dir="auto" className="whitespace-pre-wrap">
              {item.reason}
            </dd>
          </div>
        )}
        {item.role && (
          <div>
            <dt className="text-muted-foreground">{m.access_role()}</dt>
            <dd>
              {rolePresentation(item.role).label} <code>{item.role}</code>
            </dd>
          </div>
        )}
        {item.permissions.length > 0 && (
          <div>
            <dt className="text-muted-foreground">{m.access_grant_actions()}</dt>
            <dd className="flex flex-wrap gap-2">
              {item.permissions.map((action) => (
                <code key={action}>{action}</code>
              ))}
              {item.omitted > 0 && m.staff_audit_more({ count: item.omitted })}
            </dd>
          </div>
        )}
        {item.tier && (
          <div>
            <dt className="text-muted-foreground">{m.staff_audit_rate()}</dt>
            <dd>
              <code>{item.tier}</code>
            </dd>
          </div>
        )}
        {item.revision && (
          <div>
            <dt className="text-muted-foreground">{m.staff_audit_version()}</dt>
            <dd>{item.revision}</dd>
          </div>
        )}
        <IdentifierDetail label={m.staff_audit_actor_id()} value={item.actorId} />
        <IdentifierDetail label={m.staff_audit_target_id()} value={item.targetId} />
        <div>
          <dt className="text-muted-foreground">{m.moderation_workbench_triage_exact_time()}</dt>
          <dd>
            <time dateTime={item.at}>{item.at}</time>
          </dd>
        </div>
      </dl>
      {review && (
        <StaffLink className={linkClass} href={'/review/account-verifications'}>
          {m.av_review_title()}
        </StaffLink>
      )}
    </details>
  );
}

export function ActivityRows({ items, compact }: { items: Activity[]; compact: boolean }) {
  const { tasks } = useStaffWorkspace();
  const peers = items.flatMap((item) => [item.actorId, item.targetId]);
  const accounts = useStaffDuty('accounts');
  const verification = useStaffDuty('verification');
  const exposure = useStaffDuty('exposure');
  const formatter = new Intl.DateTimeFormat(getLocale(), {
    dateStyle: 'medium',
    timeStyle: compact ? 'short' : 'medium',
  });
  return (
    <ol className="divide-y text-sm">
      {items.map((item, index) => {
        const [category, label] = Object.hasOwn(actions, item.action)
          ? actions[item.action]!
          : (['moderation' as const, () => item.action] as const);
        const Icon = icons[category];
        const targetHref =
          item.action === 'content.report.triage' && tasks && routedId(item.targetId)
            ? staffHref({ view: 'tasks', reportId: item.targetId })
            : category === 'exposure'
              ? exposure
                ? '/platform/exposure'
                : null
              : category !== 'moderation' &&
                  category !== 'catalogue' &&
                  !item.subjectRole &&
                  accounts &&
                  routedId(item.targetId)
                ? account(item.targetId)
                : null;
        return (
          <li
            key={JSON.stringify([item.at, item.action, item.targetId, index])}
            className="flex min-w-0 items-start gap-3 py-3 wrap-anywhere"
          >
            <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-semibold">{label()}</span>
                {(!compact || item.result !== 'recorded') && (
                  <Badge variant="secondary">{results[item.result]()}</Badge>
                )}
                <time className="text-xs text-muted-foreground tabular-nums @md:ms-auto" dateTime={item.at}>
                  {formatter.format(new Date(item.at))}
                </time>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  <span className="text-muted-foreground">{m.staff_audit_actor()} </span>
                  <Reference
                    peers={peers}
                    id={item.actorId}
                    handle={item.actorHandle}
                    href={accounts ? account(item.actorId) : null}
                  />
                </span>
                <span>
                  <span className="text-muted-foreground">{m.staff_audit_target()} </span>
                  <Reference
                    peers={peers}
                    id={item.targetId}
                    group={category === 'exposure'}
                    handle={item.targetHandle}
                    href={targetHref}
                  />
                  {item.subjectRole && (
                    <span> · {item.subjectRole === 'owner' ? m.access_org_owners() : m.access_org_members()}</span>
                  )}
                </span>
              </div>
              {!compact && <ChangeDetails item={item} review={category === 'verification' && verification} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
