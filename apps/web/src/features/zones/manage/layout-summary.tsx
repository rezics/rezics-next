import { ResourceIdentifier } from '../../../resource-identifier';
import { m } from '../../../paraglide/messages.js';
import type { OwnedZone } from './model';

export type LayoutSummary = Pick<OwnedZone, 'id' | 'revision' | 'navigation'>;

export function LayoutIdentity({
  zone,
  locale,
  identify = false,
  peers,
  compact = false,
}: {
  zone: LayoutSummary;
  locale: string;
  identify?: boolean;
  peers?: readonly string[] | undefined;
  compact?: boolean;
}) {
  const options = { locale: locale as never };
  const routes = compact ? zone.navigation.slice(0, 3) : zone.navigation;
  return (
    <div className="min-w-0 text-sm leading-relaxed wrap-anywhere">
      <div className="flex flex-wrap items-baseline gap-x-2">
        {routes.map(({ route }) => (
          <bdi key={route} className="min-w-0">
            {route ? '/' + route : m.zone_home({}, options)}
          </bdi>
        ))}
        {routes.length < zone.navigation.length && <span>…</span>}
      </div>
      <p className="text-xs text-muted-foreground">
        {m.zone_editor_saved_head({ revision: zone.revision }, options)}
        {identify && (
          <>
            {' '}
            <ResourceIdentifier value={zone.id} peers={peers} locale={locale} />
          </>
        )}
      </p>
    </div>
  );
}
