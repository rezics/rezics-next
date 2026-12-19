import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { classifyArtifactSource } from '@rezics/distribution/artifacts';
import { fileLimit, matchFile } from './release';
import { useManagerServices, type ManagerServices, type Receipt } from './services';

const web = 'https://rezics.com';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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
    const q = term.trim();
    set(undefined);
    show(undefined);
    if (uuid.test(q)) return show(await inspect(services, q));
    const { subjects } = await services.search(q);
    if (!Array.isArray(subjects) || subjects.length > 8) throw new Error('Invalid search results.');
    set(
      subjects.flatMap((item) =>
        item?.type === 'rezics:PackageRelease' && typeof item.id === 'string' && uuid.test(item.id)
          ? [{ id: item.id, label: typeof item.labels?.en === 'string' ? item.labels.en : item.id }]
          : [],
      ),
    );
  }
  return (
    <section className="narrow space-y-5">
      <h1>Community releases</h1>
      <p>
        Find a public Package Release by name or exact ID. Only the search text or release ID goes to REZICS. Choose a
        standalone .user.js file to check against its published digest.
      </p>
      <form
        className="tools"
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled) void run(search);
        }}
      >
        <Input
          aria-label="Package release name or ID"
          className="max-w-md"
          disabled={disabled}
          placeholder="Release name or ID"
          value={term}
          maxLength={64}
          onChange={(e) => {
            edit(e.target.value);
            show(undefined);
            set(undefined);
          }}
        />
        <Button type="submit" disabled={disabled || !term.trim()}>
          Search REZICS
        </Button>
      </form>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {pending && <p role="status">Checking…</p>}
      {rows?.length === 0 && <p>No public releases found.</p>}
      {rows?.map((row) => (
        <div className="line" key={row.id}>
          <a className="link" href={web + '/en/subjects/' + row.id} target="_blank" rel="noreferrer">
            {row.label}
          </a>
          <Button
            variant="outline"
            size="sm"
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
            {receipt.name} · {receipt.version}
          </h2>
          <p>
            Matching bytes do not establish safety or authorship. Review the licence, code and requested sites before
            enabling a script.
          </p>
          <div className="tools">
            <a className="link" href={web + '/en/subjects/' + receipt.packageId} target="_blank" rel="noreferrer">
              Package and discussions
            </a>
            <a className="link" href={web + '/en/subjects/' + receipt.id} target="_blank" rel="noreferrer">
              Release · revision {receipt.revision}
            </a>
          </div>
          {receipt.sources.map((s, i) => (
            <div key={i} className="space-y-2">
              <a className="link break-all" href={s.url} target="_blank" rel="noreferrer">
                {s.url}
              </a>
              <p className="break-all">
                {s.size} bytes · SHA-256 {s.sha256}
              </p>
              <Button
                variant="outline"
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
