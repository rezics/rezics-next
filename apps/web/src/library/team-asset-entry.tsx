import { AccountPicker } from '../accounts/account-picker';
import { CatalogueField, CatalogueName, PublicAccountName } from './library-identity-fields';
import { TeamMemberList, TeamPurchasePicker } from './team-asset-choices';
import { ResourceIdentifier } from '../resource-identifier';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useState, useId, useEffect, useRef, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { SHOP_CHUNK_BYTES, verifiedShopFile, type AssetWorkspaceRecord } from '@rezics/client';
import { useSession } from '../session/query';
import { m } from '../paraglide/messages.js';
import { localFileDigest } from '../features/catalogue/local-file-digest';
import { downloadLocalBlob } from '../shell/local-download';
import type { TeamTask, TeamCommand, TeamResult } from './team-asset-server';

type Props = { viewer: string; locale: string; csrf: string };
type Access = Extract<TeamResult, { kind: 'access' }>;
type Filter = { ownerId: string; query?: string; project?: string; after?: string };
const value = (f: FormData, n: string) => String(f.get(n) ?? '').trim();
const list = (s: string) =>
  s
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
const fields = (form: FormData) => ({
  notes: value(form, 'notes'),
  tags: list(value(form, 'tags')),
  projects: list(value(form, 'projects')),
});
const formStyle = 'grid min-w-0 gap-3 sm:grid-cols-2';
const full = 'min-w-0 sm:col-span-2';
const summary = 'cursor-pointer text-sm font-medium';
const fileLimit = 32 * 1024 ** 2;
function Field({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1 text-sm" data-field={name}>
      {label}
      {children}
    </label>
  );
}
function Metadata({ row }: { row?: AssetWorkspaceRecord }) {
  return (
    <>
      <Field name="projects" label={m.library_team_projects()}>
        <Input name="projects" defaultValue={row?.item.projects.join(', ')} />
      </Field>
      <Field name="tags" label={m.subject_tags()}>
        <Input name="tags" defaultValue={row?.item.tags.join(', ')} />
      </Field>
      <div className={full}>
        <Field name="notes" label={m.library_team_notes()}>
          <Textarea name="notes" maxLength={1024} defaultValue={row?.item.notes} />
        </Field>
      </div>
    </>
  );
}
async function request(props: Props, task: TeamTask, signal: AbortSignal) {
  const { workspaceRequest } = await import('./team-asset-server');
  signal.throwIfAborted();
  return workspaceRequest({
    data: { viewer: props.viewer, locale: props.locale, task },
    headers: { 'X-CSRF-Token': props.csrf },
    signal,
  });
}
export function TeamAssetEntry({ viewer, locale }: Omit<Props, 'csrf'>) {
  const session = useSession();
  if (session.state !== 'signed-in' || !session.csrfToken || session.subject !== viewer) return null;
  return <TeamEntry viewer={viewer} locale={locale} csrf={session.csrfToken} />;
}
function TeamEntry(props: Props) {
  const [expanded, open] = useState(false);
  const visit = useId();
  const access = useQuery({
    queryKey: ['private-workspace-advice', props.viewer, props.locale, visit],
    queryFn: ({ signal }) => request(props, { kind: 'access' }, signal),
    retry: false,
    gcTime: 0,
    enabled: typeof window !== 'undefined',
  });
  if (!access.isSuccess || access.data.kind !== 'access') return null;
  return (
    <section className="space-y-3 border-y py-3" data-slot="private-asset-workspace">
      <Button size="sm" variant="outline" type="button" aria-expanded={expanded} onClick={() => open(!expanded)}>
        {m.library_team_title()}
      </Button>
      {expanded && <Workspace {...props} access={access.data} />}
    </section>
  );
}

// These identifiers are local to a single private submission. Never navigate to a Global
// Subject or request a remote URL on the strength of a component or file reference.
function PrivateDrafts({ user, ownerId, row }: { user: Props; ownerId: string; row: AssetWorkspaceRecord }) {
  const [expanded, open] = useState(false);
  const [word, filter] = useState('');
  const visit = useId();
  const data = useQuery({
    queryKey: ['private-catalogue', visit, user.viewer, ownerId, row.entryId, row.revision],
    enabled: expanded,
    retry: false,
    gcTime: 0,
    refetchInterval: expanded ? 60000 : false,
    queryFn: async ({ signal }) => {
      const detail = await request(user, { kind: 'page', ownerId, entryId: row.entryId }, signal);
      const exact =
        detail.kind === 'page' && detail.page.ownerId === ownerId
          ? detail.page.items.find((r) => r.entryId === row.entryId && r.revision === row.revision)
          : undefined;
      if (!exact?.catalogue) throw new Error();
      const { records } = JSON.parse(exact.catalogue) as {
        records: {
          id: string;
          item: { type: string; labels?: Record<string, string>; statements?: Record<string, unknown> };
        }[];
      };
      if (records.length !== row.draftCount) throw new Error();
      return records.map(({ id, item }) => ({
        id,
        title: item.labels?.[user.locale] ?? item.labels?.en ?? m.subject_value_unlabelled(),
        type: item.type,
        facts: JSON.stringify(item.statements ?? {}, null, 2),
      }));
    },
  });
  const peers = identityPeers(
    data.data ?? [],
    (record) => record.id,
    (record) => [record.title, record.type],
  );
  return (
    <details open={expanded} onToggle={(e) => open(e.currentTarget.open)} className="space-y-2">
      <summary className={summary}>
        {m.realm_view_catalogue()} · {row.draftCount}
      </summary>
      {expanded && data.isSuccess ? (
        <>
          <Input
            type="search"
            aria-label={m.search_submit()}
            placeholder={m.nav_search()}
            value={word}
            onChange={(e) => filter(e.currentTarget.value)}
          />
          <ul className="max-h-96 space-y-1 overflow-y-auto">
            {data.data
              .filter((r) =>
                [r.id, r.title, r.type, r.facts].some((text) => text.toLowerCase().includes(word.trim().toLowerCase())),
              )
              .map((r) => (
                <li key={r.id}>
                  <details>
                    <summary className="cursor-pointer">
                      {r.title} · {r.type}
                      {(peers.has(r.id) || r.title === m.subject_value_unlabelled()) && (
                        <bdi className="ms-1 font-mono text-xs text-muted-foreground">
                          {shortenIdentifier(r.id, peers.get(r.id))}
                        </bdi>
                      )}
                    </summary>
                    <ResourceIdentifier value={r.id} full />
                    <pre className="whitespace-pre-wrap text-xs">{r.facts}</pre>
                  </details>
                </li>
              ))}
          </ul>
        </>
      ) : expanded ? (
        <p>{data.isPending ? m.library_collections_preparing() : m.library_team_error()}</p>
      ) : null}
    </details>
  );
}

function WorkspaceDisclosure({ label, children }: { label: ReactNode; children: ReactNode }) {
  const [opened, open] = useState(false);
  return (
    <details
      onToggle={(event) => {
        if (event.currentTarget.open) open(true);
      }}
    >
      <summary className={summary}>{label}</summary>
      {opened && children}
    </details>
  );
}

function LinkPurchase({
  user,
  ownerId,
  send,
}: {
  user: Props;
  ownerId: string;
  send: (command: TeamCommand) => Promise<void>;
}) {
  const [chosen, choose] = useState<string | null>(null);
  return (
    <WorkspaceDisclosure label={m.library_team_link()}>
      <form
        className={formStyle + ' mt-3'}
        onSubmit={(event) => {
          event.preventDefault();
          if (!chosen) return;
          void send({
            op: 'link',
            ownerId,
            entryId: crypto.randomUUID(),
            orderId: chosen,
            ...fields(new FormData(event.currentTarget)),
          });
        }}
      >
        <div className={full}>
          <TeamPurchasePicker
            locale={user.locale}
            onChange={choose}
            read={async (input, signal) => {
              const result = await request(user, { kind: 'licenses', ownerId, ...input }, signal);
              if (result.kind !== 'licenses' || result.ownerId !== ownerId)
                throw new Error('Unavailable workspace purchase');
              return result.licenses;
            }}
          />
        </div>
        <Metadata />
        <Button type="submit" disabled={!chosen}>
          {m.library_team_link()}
        </Button>
      </form>
    </WorkspaceDisclosure>
  );
}

function Workspace({ viewer, locale, csrf, access }: Props & { access: Access }) {
  const visit = useId();
  const [filter, select] = useState<Filter>({ ownerId: viewer });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [pending, savePending] = useState<Extract<TeamTask, { kind: 'command' }>>();
  const [generation, refresh] = useState(0);
  const life = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    life.current = controller;
    return () => controller.abort();
  }, []);
  const props = { viewer, locale, csrf };
  const query = useQuery({
    queryKey: ['asset-workspace', visit, viewer, locale, filter, generation],
    queryFn: ({ signal }) => request(props, { kind: 'page', ...filter }, signal),
    retry: false,
    gcTime: 0,
    refetchInterval: 60000,
  });
  const page =
    query.isSuccess && query.data.kind === 'page' && query.data.page.ownerId === filter.ownerId
      ? query.data.page
      : null;
  const manager = page?.role === 'owner' && access.write;
  const changeable = manager || (page?.role === 'curator' && access.write);
  const search = (f: Filter) => {
    setStatus('');
    select(f);
    refresh((g) => g + 1);
  };
  async function perform(work: (signal: AbortSignal) => Promise<void>) {
    const signal = life.current?.signal;
    if (busy || !signal || signal.aborted) return;
    setBusy(true);
    setStatus('');
    try {
      await work(signal);
    } catch {
      if (!signal.aborted) setStatus(m.library_team_error());
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  async function commit(task: Extract<TeamTask, { kind: 'command' }>, signal: AbortSignal) {
    savePending(task);
    const result = await request(props, task, signal);
    if (result.kind === 'unavailable') throw new Error();
    savePending(undefined);
    if (result.kind !== 'receipt') {
      refresh((g) => g + 1);
      throw new Error();
    }
    setStatus(m.library_team_saved());
    refresh((g) => g + 1);
    return result.receipt;
  }
  const send = (command: TeamCommand) =>
    perform(async (signal) => {
      await commit({ kind: 'command', command, key: crypto.randomUUID() }, signal);
    });
  async function upload(
    file: File,
    entryId: string,
    revision: number,
    sha256: string,
    received: number,
    signal: AbortSignal,
  ) {
    for (let offset = received; offset < file.size; offset += SHOP_CHUNK_BYTES) {
      const bytes = new Uint8Array(await file.slice(offset, offset + SHOP_CHUNK_BYTES).arrayBuffer());
      let payload = '';
      for (let start = 0; start < bytes.length; start += 8192)
        payload += String.fromCharCode(...bytes.subarray(start, start + 8192));
      const result = await request(
        props,
        { kind: 'upload', ownerId: filter.ownerId, entryId, revision, offset, sha256, data: btoa(payload) },
        signal,
      );
      if (result.kind !== 'uploaded' || result.received !== offset + bytes.length) throw new Error();
      setStatus(Math.floor((result.received / file.size) * 100) + '%');
    }
    setStatus(m.library_team_saved());
    refresh((g) => g + 1);
  }
  async function create(f: FormData, signal: AbortSignal) {
    const input = f.get('file');
    const file = input instanceof File && input.name ? input : null;
    if (
      file &&
      (file.size > fileLimit || !file.size || !/^([a-zA-Z0-9][a-zA-Z0-9._-]{0,126}[a-zA-Z0-9])$/.test(file.name))
    )
      throw new Error();
    const pin = file ? { name: file.name, ...(await localFileDigest(file, signal, () => {})) } : null;
    const subjectId = value(f, 'subjectId');
    const command: TeamCommand = {
      op: 'add',
      ownerId: filter.ownerId,
      entryId: crypto.randomUUID(),
      seatLimit: Number(value(f, 'seats')),
      item: {
        ...fields(f),
        title: value(f, 'title'),
        kind: value(f, 'kind'),
        version: value(f, 'version'),
        terms: value(f, 'terms'),
        ...(subjectId ? { subjectId } : {}),
        source: file ? 'internal' : 'reference',
        files: pin ? [pin] : [],
      },
    };
    const receipt = await commit({ kind: 'command', command, key: crypto.randomUUID() }, signal);
    if (file && pin) await upload(file, command.entryId, receipt.revision, pin.sha256, 0, signal);
  }
  const ownerId = filter.ownerId;
  const inputMember = (
    <AccountPicker
      name="member"
      label={m.library_team_member()}
      viewer={viewer}
      kind="actor"
      disabled={busy || !!pending}
    />
  );
  const readMembers = async (ids: string[], signal: AbortSignal) => {
    const result = await request(props, { kind: 'members', ids }, signal);
    return result.kind === 'members' ? result.accounts : [];
  };
  const peers = identityPeers(
    page?.items ?? [],
    (row) => row.entryId,
    (row) => [row.item.title, row.item.kind, row.item.version, row.item.projects.join(', '), row.item.tags.join(', ')],
  );
  return (
    <div className="min-w-0 space-y-4 text-sm">
      <fieldset disabled={busy || !!pending} className="min-w-0 space-y-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const f = new FormData(event.currentTarget);
            const q = value(f, 'query'),
              project = value(f, 'project');
            search({
              ownerId: value(f, 'ownerId') || viewer,
              ...(q ? { query: q } : {}),
              ...(project ? { project } : {}),
            });
          }}
        >
          <AccountPicker
            name="ownerId"
            label={m.library_team_org()}
            viewer={viewer}
            kind="organization"
            required={false}
            disabled={busy || !!pending}
          />
          <Field name="query" label={m.nav_search()}>
            <Input type="search" name="query" maxLength={96} />
          </Field>
          <Field name="project" label={m.library_team_project()}>
            <Input name="project" maxLength={96} />
          </Field>
          <Button type="submit" size="sm">
            {m.search_submit()}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => refresh((g) => g + 1)}>
            {m.library_progress_index_refresh()}
          </Button>
        </form>
        {page ? (
          <div className="space-y-4" key={JSON.stringify([filter, generation])}>
            <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
              {page.organization ? <PublicAccountName id={ownerId} /> : m.library_team_personal()} ·{' '}
              {page.role === 'owner'
                ? m.managed_owner()
                : page.role === 'curator'
                  ? m.library_team_curator()
                  : m.managed_member()}
            </div>
            {manager && (
              <details>
                <summary className={summary}>{m.library_team_create()}</summary>
                <form
                  className={formStyle + ' mt-3'}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void perform((s) => create(f, s));
                  }}
                >
                  <Field name="title" label={m.library_column_title()}>
                    <Input name="title" maxLength={144} required />
                  </Field>
                  <Field name="kind" label={m.search_type()}>
                    <Input name="kind" maxLength={48} required />
                  </Field>
                  <Field name="version" label={m.game_reader_external_version()}>
                    <Input name="version" required maxLength={144} defaultValue="1.0.0" />
                  </Field>
                  <Field name="seats" label={m.library_team_seats()}>
                    <Input name="seats" type="number" min={1} max={256} defaultValue={1} required />
                  </Field>
                  <CatalogueField name="subjectId" label={m.library_team_subject()} />
                  {access.upload && (
                    <Field name="file" label={m.library_team_file()}>
                      <Input name="file" type="file" />
                    </Field>
                  )}
                  <div className={full}>
                    <Field name="terms" label={m.library_team_terms()}>
                      <Textarea name="terms" maxLength={2048} required />
                    </Field>
                  </div>
                  <Metadata />
                  <label className={full}>
                    <input type="checkbox" required /> {m.library_team_confirm()}
                  </label>
                  <Button size="sm" type="submit">
                    {m.library_subject_save()}
                  </Button>
                </form>
              </details>
            )}
            {manager && <LinkPurchase user={props} ownerId={ownerId} send={send} />}
            {manager && page.organization && (
              <WorkspaceDisclosure label={m.library_team_curator()}>
                <form
                  className="mt-3 flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send({
                      op: 'curator',
                      ownerId,
                      memberId: value(new FormData(e.currentTarget), 'member'),
                      allow: true,
                    });
                  }}
                >
                  {inputMember}
                  <Button size="sm" type="submit">
                    {m.library_team_allow()}
                  </Button>
                </form>
                <TeamMemberList members={page.curators} memberId={(id) => id} read={readMembers}>
                  {(memberId) => (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void send({ op: 'curator', ownerId, memberId, allow: false })}
                    >
                      {m.library_team_revoke()}
                    </Button>
                  )}
                </TeamMemberList>
              </WorkspaceDisclosure>
            )}
            {!page.items.length && <p>{m.library_team_empty()}</p>}
            {page.items.map((row) => {
              const { item, entryId, revision } = row;
              const fixed = { ownerId, entryId, revision };
              return (
                <article
                  key={entryId + ':' + revision}
                  className="min-w-0 space-y-2 border-t pt-3 [overflow-wrap:anywhere]"
                >
                  <h4 className="font-semibold">
                    {item.title} · {item.version}{' '}
                    {peers.has(entryId) && <ResourceIdentifier value={entryId} peers={peers.get(entryId)!} />}
                  </h4>
                  <p>
                    {item.kind} · {item.tags.join(' · ')}{' '}
                    {item.projects.map((p) => (
                      <span key={p} className="mr-1 inline-block rounded bg-muted px-2 py-1">
                        {p}
                      </span>
                    ))}
                  </p>
                  <p className="whitespace-pre-line">{item.terms}</p>
                  {item.notes && <p className="whitespace-pre-line text-muted-foreground">{item.notes}</p>}
                  {row.draftCount > 0 && <PrivateDrafts user={props} ownerId={ownerId} row={row} />}
                  {item.source === 'purchase' && (
                    <p>{row.status === 'settled' ? m.economy_settled() : m.library_team_recheck()}</p>
                  )}
                  <details>
                    <summary className={summary}>{m.economy_shop_terms()}</summary>
                    <ResourceIdentifier value={entryId} full />
                    {item.subjectId && <CatalogueName id={item.subjectId} />}
                    {item.files.map((pin) => {
                      const received = row.copies.find((copy) => copy.sha256 === pin.sha256)?.received ?? 0;
                      const ready = received === pin.size;
                      return (
                        <div className="space-y-1 py-2" key={pin.sha256}>
                          <p>
                            {pin.name} · {pin.size} B
                          </p>
                          <ResourceIdentifier full label={pin.name + ' · SHA-256'} value={pin.sha256} />
                          {manager &&
                            access.upload &&
                            item.source === 'internal' &&
                            !ready &&
                            pin.size <= fileLimit && (
                              <Field name={pin.sha256} label={m.economy_shop_resume({ file: pin.name })}>
                                <Input
                                  type="file"
                                  onChange={(e) => {
                                    const file = e.currentTarget.files?.[0];
                                    e.currentTarget.value = '';
                                    if (file)
                                      void perform(async (signal) => {
                                        if (
                                          file.name !== pin.name ||
                                          file.size !== pin.size ||
                                          (await localFileDigest(file, signal, () => {})).sha256 !== pin.sha256
                                        )
                                          throw new Error();
                                        await upload(file, entryId, revision, pin.sha256, received, signal);
                                      });
                                  }}
                                />
                              </Field>
                            )}
                          {ready && access.download && (!page.organization || row.mine) && pin.size <= fileLimit && (
                            <Button
                              size="sm"
                              type="button"
                              variant="outline"
                              onClick={() =>
                                void perform(async (signal) => {
                                  const blob = await verifiedShopFile(pin, async (offset) => {
                                    const reply = await request(
                                      props,
                                      {
                                        kind: 'file',
                                        ...fixed,
                                        sha256: pin.sha256,
                                        offset,
                                        ...(row.mine ? { project: row.mine.project } : {}),
                                      },
                                      signal,
                                    );
                                    if (reply.kind !== 'file') throw new Error();
                                    return reply.file;
                                  });
                                  signal.throwIfAborted();
                                  downloadLocalBlob(blob, pin.name);
                                })
                              }
                            >
                              {m.economy_shop_download({ file: pin.name })}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </details>
                  {changeable && (
                    <details>
                      <summary className={summary}>{m.library_collection_edit()}</summary>
                      <form
                        className={formStyle}
                        onSubmit={(e) => {
                          e.preventDefault();
                          void send({ op: 'edit', ...fixed, ...fields(new FormData(e.currentTarget)) });
                        }}
                      >
                        <Metadata row={row} />
                        <Button type="submit" size="sm">
                          {m.library_subject_save()}
                        </Button>
                      </form>
                    </details>
                  )}
                  {manager && page.organization && (
                    <WorkspaceDisclosure
                      label={
                        <>
                          {m.library_team_seats()} · {row.assigned.length}/{row.seatLimit}
                        </>
                      }
                    >
                      <TeamMemberList members={row.assigned} memberId={(seat) => seat.memberId} read={readMembers}>
                        {(seat) => (
                          <>
                            {seat.project} {seat.expiresAt && new Date(seat.expiresAt).toLocaleString(locale)}
                            <Button
                              size="sm"
                              type="button"
                              variant="outline"
                              onClick={() => void send({ op: 'revoke', ...fixed, memberId: seat.memberId })}
                            >
                              {m.library_team_revoke()}
                            </Button>
                          </>
                        )}
                      </TeamMemberList>
                      {item.projects.length ? (
                        <form
                          className="flex flex-wrap items-end gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const f = new FormData(e.currentTarget);
                            const end = value(f, 'end');
                            void send({
                              op: 'assign',
                              ...fixed,
                              memberId: value(f, 'member'),
                              project: value(f, 'project'),
                              expiresAt: end ? new Date(end).toISOString() : null,
                            });
                          }}
                        >
                          {inputMember}
                          <Field name="project" label={m.library_team_project()}>
                            <NativeSelect name="project" required>
                              {item.projects.map((p) => (
                                <NativeSelectOption value={p} key={p}>
                                  {p}
                                </NativeSelectOption>
                              ))}
                            </NativeSelect>
                          </Field>
                          <Field name="end" label={m.library_team_end()}>
                            <Input type="datetime-local" name="end" />
                          </Field>
                          <Button type="submit" size="sm">
                            {m.library_team_assign()}
                          </Button>
                        </form>
                      ) : (
                        <p>{m.library_team_project_first()}</p>
                      )}
                    </WorkspaceDisclosure>
                  )}
                  {manager && (
                    <details>
                      <summary className={summary}>{m.library_remove()}</summary>
                      <form
                        className="space-x-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void send({ op: 'remove', ...fixed });
                        }}
                      >
                        <label>
                          <input type="checkbox" required /> {m.library_team_delete()}
                        </label>
                        <Button type="submit" variant="destructive" size="sm">
                          {m.library_remove()}
                        </Button>
                      </form>
                    </details>
                  )}
                </article>
              );
            })}
            <div className="flex gap-2">
              {filter.after && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const { after, ...start } = filter;
                    search(start);
                  }}
                >
                  {m.economy_back()}
                </Button>
              )}
              {page.next && (
                <Button size="sm" onClick={() => search({ ...filter, after: page.next! })}>
                  {m.library_my_logs_next()}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <p role="status">{query.isPending ? m.library_collections_preparing() : m.library_team_error()}</p>
        )}
      </fieldset>
      <p role="status" aria-live="polite">
        {status}
      </p>
      {pending && !busy && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() =>
              void perform(async (s) => {
                await commit(pending, s);
              })
            }
          >
            {m.guide_retry()}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              savePending(undefined);
              refresh((g) => g + 1);
              setStatus('');
            }}
          >
            {m.library_copy_cancel()}
          </Button>
        </div>
      )}
    </div>
  );
}
