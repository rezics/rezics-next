import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from '../../renderer/identifier';
import {
  minecraftLoaderNames,
  minecraftLoaderVersion,
  type MinecraftContentDesktopApi,
  type MinecraftContentKind,
  type MinecraftContentOnlinePreview,
  type MinecraftContentProject,
  type MinecraftContentRelease,
  type MinecraftSelection,
  type Page,
} from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowLeft, Download, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Failure, Pager, Pending, useAction } from '../../renderer/actions';

const size = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

export function fileSize(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 ** 2) return size.format(bytes / 1024) + ' KiB';
  return size.format(bytes / 1024 ** 2) + ' MiB';
}

type Results<T> = Page<T> & { pages: string[] };
type Review = MinecraftContentOnlinePreview & { token: string };

function Pages<T>({ results, load }: { results: Results<T>; load: (pages: string[]) => void }) {
  const { pages, nextCursor } = results;
  return (
    <Pager
      cursor={pages.at(-1)}
      previous={() => load(pages.slice(0, -1))}
      next={nextCursor ? () => load([...pages, nextCursor]) : undefined}
    />
  );
}

export function ContentCatalog({
  api,
  instance,
  selection,
  kind,
  close,
}: {
  api: MinecraftContentDesktopApi;
  instance: string;
  selection: MinecraftSelection;
  kind: MinecraftContentKind;
  close: (added: boolean) => void;
}) {
  const field = useId();
  const shader = kind === 'shaderpacks';
  const title = shader ? 'shader packs' : 'resource packs';
  const action = useAction();
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<Results<MinecraftContentProject> & { query: string }>();
  const [versions, setVersions] = useState<Results<MinecraftContentRelease> & { project: MinecraftContentProject }>();
  const [review, setReview] = useState<Review>();
  const [activity, setActivity] = useState('');
  const request = useRef<string | undefined>(undefined);

  useEffect(
    () => () => {
      const key = request.current;
      request.current = undefined;
      if (key) void api.cancelMinecraftContent(key).catch(() => {});
    },
    [api],
  );

  function cancel() {
    const key = request.current;
    request.current = undefined;
    setReview(undefined);
    if (key) void api.cancelMinecraftContent(key).catch(() => {});
  }

  function load<T>(message: string, run: (key: string) => Promise<T | null>, show: (value: T) => void, keep = false) {
    void action.run(async () => {
      setActivity(message);
      const key = crypto.randomUUID();
      request.current = key;
      let retained = false;
      try {
        const result = await run(key);
        if (result !== null && request.current === key) {
          show(result);
          retained = keep;
        }
      } finally {
        if (!retained && request.current === key) request.current = undefined;
      }
    });
  }

  function search(query: string, pages: string[]) {
    load(
      'Searching Modrinth…',
      (key) => api.searchMinecraftContent(instance, kind, query, key, pages.at(-1)),
      (page) => setResults({ ...page, pages, query }),
    );
  }
  function releases(project: MinecraftContentProject, pages: string[]) {
    load(
      'Checking releases…',
      (key) => api.listMinecraftContentVersions(instance, kind, project.id, key, pages.at(-1)),
      (page) => setVersions({ ...page, pages, project }),
    );
  }
  function inspect(project: MinecraftContentProject, item: MinecraftContentRelease) {
    load(
      'Checking release, publisher and destination…',
      (key) => api.previewOnlineMinecraftContent(instance, kind, project.id, item.id, key),
      (result) => {
        if (
          result.instanceId !== instance ||
          result.kind !== kind ||
          result.gameVersion !== selection.version ||
          result.loader !== selection.loader ||
          result.loaderVersion !== minecraftLoaderVersion(selection) ||
          result.projectId !== project.id ||
          result.release.id !== item.id
        ) {
          cancel();
          throw new Error('The target or release changed. Reopen this instance and search again.');
        }
        setReview(result);
      },
      true,
    );
  }
  function install(token: string) {
    void action.run(async () => {
      setActivity('Rechecking the release, downloading and verifying the ZIP…');
      try {
        if (await api.importMinecraftContent(token)) close(true);
      } finally {
        request.current = undefined;
        setReview(undefined);
      }
    });
  }

  const projects = identityPeers(
    results?.items ?? [],
    (item) => item.id,
    (item) => [item.title, item.author, item.summary, item.downloads],
  );
  const releasesByName = identityPeers(
    versions?.items ?? [],
    (item) => item.id,
    (item) => [
      item.title,
      item.version,
      item.name,
      item.channel,
      item.publishedAt.slice(0, 10),
      fileSize(item.bytes),
      ...item.loaders,
    ],
  );
  return (
    <section aria-label={'Modrinth ' + title} className="grid min-w-0 gap-3 pt-2">
      <div className="section-heading">
        <h3>Modrinth {title}</h3>
        <Button size="sm" variant="ghost" disabled={action.pending} onClick={() => close(false)}>
          <ArrowLeft aria-hidden="true" /> Local packs
        </Button>
      </div>
      {shader && (
        <p className="muted">
          Shader packs need a compatible shader mod. A Minecraft version match does not check your shader runtime or
          graphics hardware. Install and configure the runtime separately.
        </p>
      )}
      {action.pending && (
        <div className="actions">
          <Pending>{activity}</Pending>
          <Button size="sm" variant="ghost" onClick={cancel}>
            Cancel
          </Button>
        </div>
      )}
      <Failure error={action.error} />
      {review ? (
        <section aria-label="Review Modrinth ZIP" className="grid min-w-0 gap-2 rounded-lg bg-muted/40 p-3">
          <h3 className="wrap-anywhere">
            <bdi>{review.projectTitle}</bdi> · <bdi>{review.release.title}</bdi>
          </h3>
          <MetaLine
            items={[
              review.release.version,
              review.release.channel,
              review.release.publishedAt.slice(0, 10),
              fileSize(review.release.bytes),
            ]}
          />
          <p className="wrap-anywhere">
            Published by{' '}
            <strong>
              <bdi>{review.publisher.username}</bdi>
            </strong>{' '}
            on Modrinth
          </p>
          <p className="wrap-anywhere">
            Minecraft {review.gameVersion} · {minecraftLoaderNames[review.loader]} {review.loaderVersion} ·{' '}
            {review.release.bytes.toLocaleString()} bytes
          </p>
          <code className="text-xs wrap-anywhere">
            <bdi>{review.destination}</bdi>
          </code>
          <p className="muted wrap-anywhere">Release tags · {review.release.loaders.join(', ') || 'None listed'}</p>
          <NativeDisclosure label="Verify release and SHA-512 checksum">
            <p>
              Publisher <Identifier value={review.publisher.id} full label="Publisher" />
            </p>
            <p>
              Project <Identifier value={review.projectId} full label="Project" />
            </p>
            <p>
              Release <Identifier value={review.release.id} full label="Release" />
            </p>
            <p>
              SHA-512 <Identifier full value={review.sha512} label="SHA-512" />
            </p>
          </NativeDisclosure>
          <strong>Declared dependencies</strong>
          {review.dependencies.length ? (
            <ul className="grid gap-1 text-sm">
              {review.dependencies.map((dep, i) => (
                <li className="wrap-anywhere" key={i}>
                  <Badge variant="outline">{dep.type}</Badge>{' '}
                  {[
                    dep.projectId && 'Project ' + dep.projectId,
                    dep.versionId && 'Release ' + dep.versionId,
                    dep.fileName,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'No identifier supplied'}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">None listed for this release.</p>
          )}
          <p className="muted">
            Only this ZIP will download from cdn.modrinth.com. Check dependencies and conflicts yourself. Use packs you
            trust. Select the pack in-game after installation.
          </p>
          {!action.pending && (
            <div className="actions">
              <Button size="sm" onClick={() => install(review.token)}>
                <Download aria-hidden="true" /> Download and add
              </Button>
              <Button size="sm" variant="ghost" onClick={cancel}>
                Cancel
              </Button>
            </div>
          )}
        </section>
      ) : versions ? (
        <>
          <div className="section-heading">
            <strong className="wrap-anywhere">
              <bdi>{versions.project.title}</bdi> · Minecraft {selection.version}
            </strong>
            <Button size="sm" variant="ghost" disabled={action.pending} onClick={() => setVersions(undefined)}>
              <ArrowLeft aria-hidden="true" /> Search results
            </Button>
          </div>
          {!versions.items.length && (
            <p className="muted">No listed ZIPs up to 512 MiB match this version. Try another project.</p>
          )}
          <ul className="rows" aria-label="Modrinth releases">
            {versions.items.map((item) => (
              <li className="row-item" key={item.id}>
                <div className="row-content">
                  <div className="row-text">
                    <strong className="wrap-anywhere">
                      <bdi>{item.title}</bdi>{' '}
                      {releasesByName.has(item.id) && (
                        <Identifier value={item.id} peers={releasesByName.get(item.id)} label="Release" />
                      )}
                    </strong>
                    <MetaLine
                      items={[
                        item.version,
                        item.channel,
                        item.publishedAt.slice(0, 10),
                        fileSize(item.bytes),
                        ...item.loaders,
                      ]}
                    />
                    <span className="muted wrap-anywhere">
                      <bdi>{item.name}</bdi>
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={
                      'Review ' +
                      item.title +
                      (releasesByName.has(item.id) ? ' ' + shortenIdentifier(item.id, releasesByName.get(item.id)) : '')
                    }
                    disabled={action.pending}
                    onClick={() => inspect(versions.project, item)}
                  >
                    Review
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {!action.pending && <Pages results={versions} load={(pages) => releases(versions.project, pages)} />}
        </>
      ) : (
        <>
          <form
            className="search stack items-end"
            onSubmit={(event) => {
              event.preventDefault();
              search(term.trim(), []);
            }}
          >
            <Field>
              <FieldLabel htmlFor={field}>
                Find {title} for Minecraft {selection.version}
              </FieldLabel>
              <Input
                name="content-search"
                id={field}
                type="search"
                placeholder="Leave blank for popular packs"
                value={term}
                disabled={action.pending}
                maxLength={160}
                onChange={(event) => setTerm(event.target.value)}
              />
            </Field>
            <Button size="sm" type="submit" disabled={action.pending}>
              <Search aria-hidden="true" /> Search Modrinth
            </Button>
          </form>
          {!results && (
            <p className="muted">
              Searching sends your query, pack type and game version to Modrinth. You can review releases before
              downloading.
            </p>
          )}
          {results && (
            <>
              <p className="muted wrap-anywhere" role="status">
                {results.items.length
                  ? results.query
                    ? 'Results for “' + results.query + '”'
                    : 'Popular ' + title
                  : 'No matching ' + title + '. Try another search.'}
              </p>
              <ul className="rows" aria-label="Modrinth results">
                {results.items.map((item) => (
                  <li className="row-item" key={item.id}>
                    <div className="row-content">
                      <div className="row-text">
                        <strong className="wrap-anywhere">
                          <bdi>{item.title}</bdi>{' '}
                          {projects.has(item.id) && (
                            <Identifier value={item.id} peers={projects.get(item.id)} label="Project" />
                          )}
                        </strong>
                        <MetaLine items={['By ' + item.author, item.downloads.toLocaleString() + ' downloads']} />
                        <span className="muted wrap-anywhere">
                          <bdi>{item.summary}</bdi>
                        </span>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={
                          'Releases for ' +
                          item.title +
                          (projects.has(item.id) ? ' ' + shortenIdentifier(item.id, projects.get(item.id)) : '')
                        }
                        disabled={action.pending}
                        onClick={() => releases(item, [])}
                      >
                        Releases
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
              {!action.pending && <Pages results={results} load={(pages) => search(results.query, pages)} />}
            </>
          )}
        </>
      )}
    </section>
  );
}
