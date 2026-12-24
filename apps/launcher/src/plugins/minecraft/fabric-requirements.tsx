import type { FabricModInfo } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';

export function FabricRequirements({ info }: { info?: FabricModInfo }) {
  if (!info || !(info.provides.length || info.requires.length || info.requiredBy?.length)) return null;
  const active = info.requires.filter(({ match }) => match?.enabled);
  const unresolved = info.requires.filter(({ match }) => !match?.enabled);
  function requirement({ id, versions, match }: FabricModInfo['requires'][number]) {
    return (
      <li key={id}>
        <code>{id}</code> · <bdi>{versions.join(' or ')}</bdi>
        <div className="muted">
          {match ? (
            <>
              {match.enabled ? 'Active ID' : 'Disabled'} · <bdi>{match.name}</bdi> · <bdi>{match.version}</bdi>
            </>
          ) : (
            'No matching top-level ID'
          )}
        </div>
      </li>
    );
  }
  return (
    <div className="grid min-w-0 gap-1 wrap-anywhere text-sm">
      {!!info.provides.length && <p>Provides {info.provides.join(', ')}</p>}
      {info.requiredBy && (
        <p>
          Requested by {info.requiredBy.join(', ')}
          {info.requiredBy.length === 8 ? ' (first 8)' : ''}
        </p>
      )}
      {!!unresolved.length && (
        <>
          <strong>Check Fabric requirements</strong>
          <ul className="grid gap-1">{unresolved.map(requirement)}</ul>
        </>
      )}
      {!!active.length && (
        <NativeDisclosure label={'Active Fabric IDs · ' + active.length}>
          <ul className="grid gap-1">{active.map(requirement)}</ul>
        </NativeDisclosure>
      )}
      {!!info.requires.length && (
        <p className="muted">Top-level Fabric IDs only. Versions and nested mods aren’t checked.</p>
      )}
    </div>
  );
}
