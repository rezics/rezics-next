import { classifyArtifactSource } from '@rezics/distribution/artifacts';
import type { InstalledPackage, ReleaseRef } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Input } from '@rezics/ui/shadcn/input';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { useState } from 'react';

export function WorkshopDraft({ items, gameVersion }: { items: InstalledPackage[]; gameVersion: string }) {
  const authors = items.filter(
    (item) => item.source === 'local' && item.modDetails?.integrity.algorithm === 'sha256' && !item.fileIssue,
  );
  return (
    <NativeDisclosure label="Prepare a Fabric publication">
      <p className="muted">
        Import your own JAR first. Select its exact dependencies and check distribution rights. A curator reviews the
        declaration and publishes through the Launcher API. Drafts stay here.
      </p>
      {!authors.length && <p>No verified local JARs in this installation.</p>}
      {authors.map((item) => (
        <JarDraft
          key={item.id + item.modDetails!.integrity.digest}
          item={item}
          items={items}
          gameVersion={gameVersion}
        />
      ))}
    </NativeDisclosure>
  );
}

function JarDraft(props: Parameters<typeof Draft>[0]) {
  // Preserve user input after closing a draft without creating a full dependency picker for every installed JAR.
  const [started, setStarted] = useState(false);
  return (
    <NativeDisclosure
      label={props.item.title + ' · ' + props.item.version}
      onToggle={(e) => {
        if (e.currentTarget.open) setStarted(true);
      }}
    >
      {started && <Draft {...props} />}
    </NativeDisclosure>
  );
}

function Draft({
  item,
  items,
  gameVersion,
}: {
  item: InstalledPackage;
  items: InstalledPackage[];
  gameVersion: string;
}) {
  const [packageId, setPackageId] = useState('');
  const [id, setId] = useState('');
  const [publisher, setPublisher] = useState('');
  const [license, setLicense] = useState('');
  const [changes, setChanges] = useState('');
  const [url, setUrl] = useState('');
  const [requires, setRequires] = useState<ReleaseRef[]>([]);
  const dependencies = items.filter((row) => row.source === 'rezics' && row.releaseId && !row.fileIssue);
  const { size, digest: sha256 } = item.modDetails!.integrity;
  const draft = {
    package: { id: packageId, kind: 'minecraft-mod', publisher, title: item.title, summary: changes.slice(0, 1000) },
    release: {
      id,
      packageId,
      version: item.version,
      artifact: { url, size, sha256 },
      requires,
      compatibility: { kind: 'minecraft-mod', loader: 'fabric', gameVersion, workshop: { license, changes } },
    },
  };
  const ready =
    /^[a-z0-9][a-z0-9-]{0,62}\.[a-z0-9][a-z0-9._-]{0,95}$/u.test(packageId) &&
    /^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,127}$/u.test(id) &&
    !!publisher.trim() &&
    !!license.trim() &&
    !!changes.trim() &&
    !!classifyArtifactSource(url) &&
    requires.every(
      (need) =>
        need.packageId !== packageId &&
        dependencies.some((dep) => dep.id === need.packageId && dep.releaseId === need.releaseId),
    );
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <p>
        Fabric {gameVersion} · {size.toLocaleString()} bytes · SHA-256 <code className="wrap-anywhere">{sha256}</code>
      </p>
      <label>
        Package ID
        <Input
          maxLength={160}
          value={packageId}
          placeholder="studio.project"
          onChange={(e) => {
            setPackageId(e.target.value);
          }}
        />
      </label>
      <label>
        Release ID
        <Input maxLength={128} value={id} placeholder="release-1" onChange={(e) => setId(e.target.value)} />
      </label>
      <label>
        Publisher
        <Input maxLength={120} value={publisher} onChange={(e) => setPublisher(e.target.value)} />
      </label>
      <label>
        Licence
        <Input maxLength={128} value={license} onChange={(e) => setLicense(e.target.value)} />
      </label>
      <label>
        Changes
        <Input maxLength={2048} value={changes} onChange={(e) => setChanges(e.target.value)} />
      </label>
      <label>
        Public HTTPS download URL
        <Input type="url" maxLength={2048} value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <p>Required releases · {requires.length} of 16</p>
      {!dependencies.length && <p>Install required REZICS releases here before declaring dependencies.</p>}
      {dependencies.map((dep) => {
        const selected = requires.some((need) => need.packageId === dep.id);
        return (
          <label className="flex items-center gap-2" key={dep.id}>
            <Checkbox
              checked={selected}
              disabled={!selected && (requires.length >= 16 || dep.id === packageId)}
              onCheckedChange={(value) =>
                setRequires((current) =>
                  value
                    ? [...current, { packageId: dep.id, releaseId: dep.releaseId! }]
                    : current.filter((need) => need.packageId !== dep.id),
                )
              }
            />
            <span>
              {dep.id} · {dep.releaseId}
            </span>
          </label>
        );
      })}
      {ready ? (
        <>
          <p>
            Curator review · POST <code>/v1/launcher/packages/{packageId}/releases</code>
          </p>
          <pre className="max-h-64 overflow-auto p-2 select-all whitespace-pre-wrap wrap-anywhere" tabIndex={0}>
            {JSON.stringify(draft, null, 2)}
          </pre>
        </>
      ) : (
        <p className="muted">
          Enter a namespaced ID, release ID and complete all fields for the curator review document.
        </p>
      )}
    </div>
  );
}
