import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { identityPeers, ShortIdentifier } from '@rezics/ui/short-identifier';
import { firstPickerPage, pickerPages, type PickerPosition } from '@rezics/ui/entity-picker-pages';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { classifyArtifactSource } from '@rezics/distribution/artifacts';
import { maxCatalogueLocations } from '@rezics/distribution/catalogue-files';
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

function ReleaseReference({
  id,
  peers,
  full,
}: {
  id: string;
  peers?: readonly string[] | undefined;
  full?: boolean | undefined;
}) {
  return (
    <ShortIdentifier
      value={id}
      full={full}
      peers={peers}
      label="Release"
      labels={{ copy: 'Copy reference', copied: 'Copied', failed: 'Copy this reference manually' }}
    />
  );
}

async function inspect(services: ManagerServices, id: string, offset = 0): Promise<Receipt> {
  const data = await services.inspect(id, offset);
  if (
    data.id !== id ||
    !uuid.test(data.packageId) ||
    typeof data.name !== 'string' ||
    !Number.isSafeInteger(data.revision) ||
    typeof data.version !== 'string' ||
    !Array.isArray(data.sources) ||
    !data.sources.length ||
    data.sources.length > 12 ||
    data.offset !== offset ||
    offset + data.sources.length > maxCatalogueLocations ||
    (data.next !== null &&
      (data.sources.length !== 12 || data.next !== offset + 12 || data.next >= maxCatalogueLocations)) ||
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

type ReleasePage = PickerPosition & { rows: { id: string; label: string; detail?: string }[]; next: string | null };

export function Community({ busy, accept }: { busy: boolean; accept: (source: string) => Promise<void> }) {
  const services = useManagerServices();
  const [term, edit] = useState('');
  const [page, set] = useState<ReleasePage>();
  const rows = page?.rows;
  const { previous, following } = pickerPages(page, page?.next);
  const paged = !!(previous || following);
  const [receipt, show] = useState<Receipt>();
  const [pending, wait] = useState(false);
  const [error, fail] = useState('');
  const review = useRef<HTMLHeadingElement>(null);
  const matches = useRef<HTMLHeadingElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) notice.current?.focus();
  }, [error]);
  const returning = useRef<string | null>(null);
  const choices = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    if (receipt) review.current?.focus();
    else if (returning.current) {
      choices.current.get(returning.current)?.focus();
      returning.current = null;
    } else if (page) matches.current?.focus();
  }, [receipt, page]);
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
  async function search(position = firstPickerPage) {
    if (!query) return;
    show(undefined);
    if ('id' in query) return show(await inspect(services, query.id));
    const { subjects, next } = await services.search(query.name, position.cursors.at(-1));
    if (
      !Array.isArray(subjects) ||
      subjects.length > 8 ||
      (next !== null && (typeof next !== 'string' || !next || next.length > 4864 || position.cursors.includes(next)))
    )
      throw new Error('Invalid search results. Search again from the first page.');
    const seen = new Set<string>();
    set({
      ...position,
      next,
      rows: subjects.flatMap((item) => {
        if (
          item?.type !== 'rezics:PackageRelease' ||
          typeof item.id !== 'string' ||
          !uuid.test(item.id) ||
          seen.has(item.id)
        )
          return [];
        seen.add(item.id);
        const label = Object.values(item.labels ?? {}).find((value) => typeof value === 'string' && value.trim()) ?? '';
        const detail = item.summary?.description?.value;
        return [
          {
            id: item.id,
            label: typeof item.labels?.en === 'string' && item.labels.en.trim() ? item.labels.en : label,
            ...(typeof detail === 'string' && detail.trim() && { detail: detail.slice(0, 240) }),
          },
        ];
      }),
    });
  }
  function turn(event: KeyboardEvent) {
    if (disabled || receipt || event.nativeEvent.isComposing) return;
    const position = event.key === 'PageDown' ? following : event.key === 'PageUp' ? previous : undefined;
    if (!position) return;
    event.preventDefault();
    void run(() => search(position));
  }
  async function move(offset: number) {
    if (!receipt) return;
    const next = await inspect(services, receipt.id, offset);
    if (
      next.revision !== receipt.revision ||
      next.packageId !== receipt.packageId ||
      next.version !== receipt.version
    ) {
      show(undefined);
      throw new Error('Release evidence changed. Inspect it again.');
    }
    show(next);
  }
  return (
    <section className="narrow">
      <h1>Community releases</h1>
      <p>
        Find a public Package Release by name or paste a REZICS release link. Check a standalone .user.js file against
        its published digest on this device.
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
          onKeyDown={turn}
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
        <p ref={notice} tabIndex={-1} role="alert" className="notice">
          {error}
        </p>
      )}
      {pending && <p role="status">Checking…</p>}
      {!receipt && page && (
        <>
          <h2 ref={matches} tabIndex={-1} onKeyDown={turn}>
            Release results{paged && ' · Page ' + page.number}
          </h2>
          {paged && (
            <div className="tools" role="group" aria-label="Release result pages">
              {previous && (
                <Button
                  variant="outline"
                  className="ui-control"
                  disabled={disabled}
                  onClick={() => void run(() => search(previous))}
                >
                  {previous.number === 1 && page.number > 2 ? 'First releases' : 'Previous releases'}
                </Button>
              )}
              {following && (
                <Button
                  variant="outline"
                  className="ui-control"
                  disabled={disabled}
                  onClick={() => void run(() => search(following))}
                >
                  Next releases
                </Button>
              )}
            </div>
          )}
          {page.rows.length === 0 && (
            <p role="status">{paged ? 'No public releases on this page.' : 'No public releases found.'}</p>
          )}
        </>
      )}
      {!receipt &&
        rows?.map((row) => (
          <div className="line border-b border-border pb-3" key={row.id}>
            <span className="min-w-0 flex-1 basis-56 wrap-anywhere">
              <a
                className="link ui-touch-target"
                href={web + '/en/subjects/' + row.id}
                target="_blank"
                rel="noreferrer"
              >
                {row.label || 'Package Release'}
              </a>{' '}
              {row.detail && <bdi className="block text-sm text-muted-foreground">{row.detail}</bdi>}
              {(paged || !row.label || ties.has(row.id)) && (
                <ReleaseReference id={row.id} peers={ties.get(row.id)} full={paged} />
              )}
            </span>
            <Button
              ref={(button) => {
                if (button) choices.current.set(row.id, button);
                else choices.current.delete(row.id);
              }}
              aria-label={
                paged || ties.has(row.id) || !row.label
                  ? 'Review file evidence for ' + (row.label || 'Package Release') + ' ' + row.id
                  : undefined
              }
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
          {rows && (
            <Button
              variant="outline"
              className="ui-control justify-self-start"
              disabled={disabled}
              onClick={() => {
                returning.current = receipt.id;
                show(undefined);
              }}
            >
              Back to results
            </Button>
          )}
          <h2 ref={review} tabIndex={-1}>
            {receipt.name} · {receipt.version}{' '}
            <ReleaseReference id={receipt.id} peers={ties.get(receipt.id)} full={paged} />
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
          {(receipt.offset > 0 || receipt.next !== null) && (
            <div className="tools">
              <span role="status">
                {receipt.sources.length === 1
                  ? 'Location ' + (receipt.offset + 1)
                  : 'Locations ' + (receipt.offset + 1) + '–' + (receipt.offset + receipt.sources.length)}
              </span>
              <Button
                variant="outline"
                className="ui-control"
                disabled={disabled || !receipt.offset}
                onClick={() => void run(() => move(receipt.offset - 12))}
              >
                Previous locations
              </Button>
              <Button
                variant="outline"
                className="ui-control"
                disabled={disabled || receipt.next === null}
                onClick={() => void run(() => move(receipt.next!))}
              >
                Next locations
              </Button>
            </div>
          )}
          {receipt.sources.map((s, i) => (
            <div key={receipt.offset + i} className="space-y-2">
              <a className="link ui-touch-target break-all" href={s.url} target="_blank" rel="noreferrer">
                {s.url}
              </a>
              <p className="break-all">
                {s.size} bytes · SHA-256 {s.sha256}
              </p>
              <Button
                variant="outline"
                className="ui-control"
                aria-label={
                  receipt.offset || receipt.sources.length > 1 || receipt.next
                    ? 'Verify and add downloaded file from location ' + (receipt.offset + i + 1)
                    : undefined
                }
                disabled={disabled}
                onClick={() =>
                  void run(async () => {
                    const file = await services.chooseFile('.user.js');
                    if (!file) return;
                    const latest = await inspect(services, receipt.id, receipt.offset);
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
