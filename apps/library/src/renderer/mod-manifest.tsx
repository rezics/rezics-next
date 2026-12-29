import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import type { Manifest } from '../shared/profiles-cloud';

export function ManifestSummary({ value }: { value: Manifest }) {
  return (
    <div className="grid gap-2">
      <p>
        {value.game} {value.version} · {value.loader} {value.loaderVersion}
      </p>
      {!value.artifacts.length ? (
        <span className="muted">No mods</span>
      ) : (
        <NativeDisclosure label={value.artifacts.length === 1 ? '1 artifact' : value.artifacts.length + ' artifacts'}>
          <ol className="grid max-h-64 list-decimal gap-2 overflow-auto pl-5">
            {value.artifacts.map((file) => (
              <li key={file.id}>
                <bdi>{file.id}</bdi> {file.version} · {file.source} {file.releaseId}
                {!file.id.startsWith('provider.') && (file.enabled ? ' · Enabled' : ' · Disabled')}
                {file.requires.length > 0 && <p>Requires {file.requires.join(', ')}</p>}
                <code className="muted select-all text-xs">
                  SHA-{file.digest.length * 4} {file.digest}
                </code>
              </li>
            ))}
          </ol>
        </NativeDisclosure>
      )}
    </div>
  );
}
