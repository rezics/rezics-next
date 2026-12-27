import type { AdminAccount, AdminActivity, AdminProduct } from '@rezics/auth-contract';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { AuthIdentifier } from './auth-identifier';
import { m } from './paraglide/messages.js';

export function AdminActivityList({
  items,
  viewerId,
  account,
  productNames,
  locale,
}: {
  items: AdminActivity[];
  viewerId: string;
  account: AdminAccount | null;
  productNames: Record<AdminProduct, string>;
  locale: string;
}) {
  const peers = [viewerId, ...items.flatMap((row) => [row.actorId, row.targetId])];
  const grants = new Map([
    ['access.grant.create', m.auth_admin_log_grant()],
    ['access.grant.change', m.auth_admin_log_change()],
    ['access.grant.revoke', m.auth_admin_log_revoke()],
    ['access.role-grant.create', m.auth_admin_log_role_grant()],
    ['access.role-grant.change', m.auth_admin_log_role_change()],
    ['access.role-grant.revoke', m.auth_admin_log_role_revoke()],
  ]);
  const lifecycle = new Map([
    ['access.account.suspend', m.auth_admin_log_suspend()],
    ['access.account.reinstate', m.auth_admin_log_reinstate()],
  ]);
  const results = {
    recorded: m.auth_admin_log_recorded(),
    unchanged: m.auth_admin_log_unchanged(),
    accepted: m.auth_admin_log_accepted(),
  };
  const gates = new Map(Object.entries(productNames).map(([key, name]) => ['gate:' + key, name]));

  return (
    <ol className="platform-admin-rows text-sm">
      {items.map((item, index) => {
        const grant = grants.get(item.action);
        const accountAction = lifecycle.get(item.action);
        // The staff feed also targets groups, reports and resources. Only the selected lookup supplies a handle.
        const accountTarget =
          accountAction !== undefined ||
          (grant !== undefined && (account?.accountId === item.targetId || viewerId === item.targetId));
        const parties = [
          { label: m.auth_admin_log_actor(), id: item.actorId, isAccount: true },
          {
            label: accountTarget ? m.auth_admin_log_affected() : m.auth_admin_log_target(),
            id: item.targetId,
            isAccount: accountTarget,
          },
        ];
        const count = item.permissions.length + item.omitted;
        const permission = item.permissions[0];
        return (
          <li key={index}>
            <details className="min-w-0">
              <NativeDisclosureSummary className="auth-disclosure items-start after:mt-1.5">
                <span className="grid min-w-0 flex-1 gap-1.5">
                  <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span className="font-semibold">
                      {grant ?? accountAction ?? <code dir="ltr">{item.action}</code>}
                      {count > 1 ? (
                        <> · {m.auth_inventory_permissions({ count: String(count) })}</>
                      ) : (
                        permission && <> · {gates.get(permission) ?? <code dir="ltr">{permission}</code>}</>
                      )}
                    </span>
                    <span>{results[item.result]}</span>
                    <time dateTime={item.at} className="text-xs text-muted-foreground sm:ms-auto">
                      {new Date(item.at).toLocaleString(locale)}
                    </time>
                  </span>
                  {item.omitted > 0 && <span>{m.auth_admin_log_omitted({ count: String(item.omitted) })}</span>}
                  <span className="grid grid-cols-[min(38%,10rem)_minmax(0,1fr)] items-baseline gap-x-2 gap-y-0.5">
                    {parties.map(({ label, id, isAccount }) => {
                      const handle = isAccount && account?.accountId === id && account.handle;
                      return (
                        <span key={label} className="contents">
                          <span className="text-muted-foreground">{label}</span>
                          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                            {handle ? <bdi>@{handle}</bdi> : isAccount && id === viewerId && m.auth_admin_self()}
                            <code dir="ltr">{shortenIdentifier(id, peers)}</code>
                          </span>
                        </span>
                      );
                    })}
                  </span>
                  <span className="sr-only">{m.auth_admin_log_details()}</span>
                </span>
              </NativeDisclosureSummary>
              <div className="mt-3 grid gap-2 border-s-2 ps-3">
                <code dir="ltr">
                  {item.action} · {item.result}
                </code>
                {item.permissions.map((value, i) => (
                  <p key={i}>
                    {count > 1 && gates.has(value) && <>{gates.get(value)} · </>}
                    <code dir="ltr">{value}</code>
                  </p>
                ))}
                <dl className="grid gap-2">
                  {parties.map(({ label, id }) => (
                    <div key={label}>
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd>
                        <AuthIdentifier full value={id} label={label} />
                      </dd>
                    </div>
                  ))}
                </dl>
                <time dateTime={item.at} className="text-xs text-muted-foreground">
                  {item.at}
                </time>
              </div>
            </details>
          </li>
        );
      })}
    </ol>
  );
}
