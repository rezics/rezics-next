import { useState } from 'react';
import { identityPeers, ShortIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { classifyArtifactSource } from '@rezics/distribution/artifacts';
import { fileLimit, matchFile } from './release';
import { useManagerServices, type ManagerServices, type Receipt } from './services';

const web = 'https://rezics.com';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Community releases are public only. A link supplies an ID to the same evidence reader.
function releaseQuery(input: string): { id: string } | { name: string } | undefined {
  const value = input.trim();
  if (!value) return;
  if (uuid.test(value.toLowerCase())) return { id: value.toLowerCase() };
  if (!/^(?:[a-z][a-z0-9+.-]*:\/\/|\/|https?:|file:|data:|javascript:)/i.test(value))
    return [...value].length <= 64 ? { name: value } : undefined;
  if (value.startsWith('//') || value.includes('\\')) return;
  try {
    const url = new URL(value, web);
    if (url.origin !== web || url.username || url.password) return;
    const id = /^\/(?:[a-z]{2,3}(?:-[a-z]{2,4})?\/)?subjects\/([^/]+)(?:\/[^/]*)?\/?$/i
      .exec(url.pathname)?.[1]
      ?.toLowerCase();
    if (id && uuid.test(id)) return { id };
  } catch {
    return;
  }
}

function ReleaseReference({ id, peers }: { id: string; peers?: readonly string[] }) {
  return (
    <ShortIdentifier
      value={id}
      peers={peers}
      label="Release"
      labels={{ copy: 'Copy reference', copied: 'Copied', failed: 'Copy this reference manually' }}
    />
  );
}

async function inspect(services: ManagerServices, id: string): Promise<Receipt> {
  const data = await services.inspect(id);
  if (
    data.id !== id ||
    !uuid.test(data.packageId) ||
    typeof data.name !== 'string' ||
    !Number.isSafeInteger(data.revision) ||
    typeof data.version !== 'string' ||
    !Array.isArray(data.sources) ||
    !data.sources.length ||
    data.sources.length > 12 ||
    data.sources.some(
      (s) =>
        !uuid.test(s.file) ||
        !classifyArtifactSource(s.url) ||
        !Number.isSafeInteger(s.size) ||
        s.size < 1 ||
        s.size > fileLimit ||
        !/^[0-9a-f]{64}$/.test(s.sha256),
    )
  )
    throw new Error('Incomplete file evidence.');
  return data;
}

export function Community({ busy, accept }: { busy: boolean; accept: (source: string) => Promise<void> }) {
  const services = useManagerServices();
  const [term, edit] = useState('');
  const [rows, set] = useState<{ id: string; label: string }[]>();
  const [receipt, show] = useState<Receipt>();
  const [pending, wait] = useState(false);
  const [error, fail] = useState('');
  const disabled = busy || pending;
  const query = releaseQuery(term);
  const ties = identityPeers(
    rows ?? [],
    (row) => row.id,
    (row) => [row.label],
  );
  async function run(action: () => Promise<void>) {
    wait(true);
    fail('');
    try {
      await action();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Check access and try again.');
    } finally {
      wait(false);
    }
  }
  async function search() {
    if (!query) return;
    set(undefined);
    show(undefined);
    if ('id' in query) return show(await inspect(services, query.id));
    const { subjects } = await services.search(query.name);
    if (!Array.isArray(subjects) || subjects.length > 8) throw new Error('Invalid search results.');
    const seen = new Set<string>();
    set(
      subjects.flatMap((item) => {
        if (
          item?.type !== 'rezics:PackageRelease' ||
          typeof item.id !== 'string' ||
          !uuid.test(item.id) ||
          seen.has(item.id)
        )
          return [];
        seen.add(item.id);
        const label = Object.values(item.labels ?? {}).find((value) => typeof value === 'string' && value.trim()) ?? '';
        return [
          { id: item.id, label: typeof item.labels?.en === 'string' && item.labels.en.trim() ? item.labels.en : label },
        ];
      }),
    );
  }
  return (
    <section className="narrow">
      <h1>Community releases</h1>
      <p>
        Find a public Package Release by name or paste a REZICS release link. Only the search text or release ID goes to
        REZICS. Choose a standalone .user.js file to check against its published digest.
      </p>
      <form
        className="tools"
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled) void run(search);
        }}
      >
        <Input
          aria-label="Package release name, link or ID"
          className="max-w-md"
          disabled={disabled}
          placeholder="Release name, link or ID"
          value={term}
          maxLength={2048}
          onChange={(e) => {
            edit(e.target.value);
            fail('');
            show(undefined);
            set(undefined);
          }}
        />
        <Button type="submit" className="ui-control" disabled={disabled || !query}>
          Search REZICS
        </Button>
      </form>
      {term.trim() && !query && <p role="status">Use a name up to 64 characters or a release link from rezics.com.</p>}
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {pending && <p role="status">Checking…</p>}
      {rows?.length === 0 && <p>No public releases found.</p>}
      {rows?.map((row) => (
        <div className="line" key={row.id}>
          <span className="min-w-0 wrap-anywhere">
            <a className="link ui-touch-target" href={web + '/en/subjects/' + row.id} target="_blank" rel="noreferrer">
              {row.label || 'Package Release'}
            </a>{' '}
            {(!row.label || ties.has(row.id)) && <ReleaseReference id={row.id} peers={ties.get(row.id)} />}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="ui-control-sm"
            disabled={disabled}
            onClick={() =>
              void run(async () => {
                show(undefined);
                show(await inspect(services, row.id));
              })
            }
          >
            Review file evidence
          </Button>
        </div>
      ))}
      {receipt && (
        <section className="source space-y-4">
          <h2>
            {receipt.name} · {receipt.version}{' '}
            {ties.has(receipt.id) && <ReleaseReference id={receipt.id} peers={ties.get(receipt.id)} />}
          </h2>
          <p>
            Matching bytes do not establish safety or authorship. Review the licence, code and requested sites before
            enabling a script.
          </p>
          <div className="tools">
            <a
              className="link ui-touch-target"
              href={web + '/en/subjects/' + receipt.packageId}
              target="_blank"
              rel="noreferrer"
            >
              Package and discussions
            </a>
            <a
              className="link ui-touch-target"
              href={web + '/en/subjects/' + receipt.id}
              target="_blank"
              rel="noreferrer"
            >
              Release · revision {receipt.revision}
            </a>
          </div>
          {receipt.sources.map((s, i) => (
            <div key={i} className="space-y-2">
              <a className="link ui-touch-target break-all" href={s.url} target="_blank" rel="noreferrer">
                {s.url}
              </a>
              <p className="break-all">
                {s.size} bytes · SHA-256 {s.sha256}
              </p>
              <Button
                variant="outline"
                className="ui-control"
                disabled={disabled}
                onClick={() =>
                  void run(async () => {
                    const file = await services.chooseFile('.user.js');
                    if (!file) return;
                    const latest = await inspect(services, receipt.id);
                    if (JSON.stringify(latest) !== JSON.stringify(receipt)) {
                      show(undefined);
                      throw new Error('Release evidence changed. Inspect it again.');
                    }
                    await accept(await matchFile(file, s, receipt.version));
                  })
                }
              >
                Verify and add downloaded file
              </Button>
            </div>
          ))}
        </section>
      )}
    </section>
  );
}
