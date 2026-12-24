import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import { useId } from 'react';
import { AuthButton as Button } from './button';
import { m } from './paraglide/messages.js';
import { permissionDescription, permissionRemovalLabel } from './permission-description';
import { Permission } from './permission-view';

type ReviewAction = { kind: 'remove' | 'restore'; select: (scope: string) => void };

function ReviewPermission({
  scope,
  action,
  unknown,
}: {
  scope: string;
  action?: ReviewAction | undefined;
  unknown: boolean;
}) {
  const description = useId();
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
      <div id={description} className={unknown ? 'min-w-0 flex-1' : 'grid min-w-0 flex-1 basis-52 gap-1'}>
        {unknown ? (
          <code dir="ltr" className="font-mono text-sm select-text">
            {scope}
          </code>
        ) : (
          <Permission scope={scope} />
        )}
      </div>
      {action ? (
        <Button
          variant="outline"
          data-review-scope={scope}
          aria-describedby={description}
          aria-label={
            action.kind === 'remove'
              ? permissionRemovalLabel(scope)
              : m.auth_inventory_restore_permission_exact({ permission: permissionDescription(scope).label, scope })
          }
          onClick={() => action.select(scope)}
        >
          {action.kind === 'remove' ? m.auth_permission_description_remove() : m.auth_connected_restore()}
        </Button>
      ) : null}
    </li>
  );
}

export function ConnectedPermissions({
  scopes,
  label,
  overview,
  action,
  showExplanation = true,
}: {
  scopes: string[];
  label: string;
  overview?: boolean;
  showExplanation?: boolean;
  action?: ReviewAction | undefined;
}) {
  const known: string[] = [];
  const unknown: string[] = [];
  for (const scope of scopes) {
    (permissionDescription(scope).unknown ? unknown : known).push(scope);
  }
  const warningId = useId();
  return (
    <div className="grid min-w-0 gap-3 wrap-anywhere">
      {known.length ? (
        <ul className={overview ? 'grid min-w-0' : 'grid min-w-0 gap-4'} aria-label={label}>
          {known.map((scope) => {
            if (!overview) return <ReviewPermission key={scope} scope={scope} action={action} unknown={false} />;
            const { label: title, detail } = permissionDescription(scope);
            return (
              <li key={scope}>
                <details className="group">
                  <NativeDisclosureSummary className="flex min-h-11 items-center gap-2 font-medium no-underline hover:underline">
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground group-open:rotate-90"
                    />
                    {title}
                  </NativeDisclosureSummary>
                  <div className="grid gap-1 pb-3 ps-6 text-muted-foreground">
                    <p>{detail}</p>
                    <code dir="ltr" className="font-mono text-sm select-text">
                      {scope}
                    </code>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      ) : null}
      {unknown.length ? (
        <div className="grid min-w-0 gap-2 border-s-2 border-amber-500 ps-3">
          <p className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300" id={warningId}>
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
            {unknown.length === 1
              ? m.auth_permission_description_unknown()
              : m.auth_connected_unrecognized({ count: unknown.length })}
          </p>
          {showExplanation ? (
            <p className="text-sm text-muted-foreground">{m.auth_connected_unrecognized_detail()}</p>
          ) : null}
          {action ? (
            <ul aria-labelledby={warningId} className="grid gap-2">
              {unknown.map((scope) => (
                <ReviewPermission key={scope} scope={scope} unknown={true} action={action} />
              ))}
            </ul>
          ) : (
            <ul aria-labelledby={warningId} className="flex min-w-0 flex-wrap gap-x-5 gap-y-1">
              {unknown.map((scope) => (
                <li key={scope}>
                  <code dir="ltr" className="font-mono text-sm select-text">
                    {scope}
                  </code>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
