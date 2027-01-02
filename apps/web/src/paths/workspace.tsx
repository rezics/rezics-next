import {
  PATH_MAX_BYTES,
  ROOT_NAMESPACE_ID,
  normalizePathPrefix,
  type PathBinding,
  type PathNamespace,
  type PathPage,
  type PathTarget,
} from '@rezics/operations/paths';
import { ContentActionMenu } from '@rezics/ui/content-actions';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Link, useRouter } from '@tanstack/react-router';
import { ArrowLeft, ChevronRight, Pencil, Plus, Settings, Star, Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { PageHeading } from '../shell/page-heading';
import { useNameReturn } from './name-return';
import { pathHref, pathManagerHref, selectedTarget, type PathSearch } from './address';
import { PathEditor, accessName, type Editing, type OpenEditor, type PathAccounts } from './editor';
import { AddressLookup, policyName } from './target-fields';
import { changePath, type PathCommand, type PathWorkspace } from './server';
import { headingClass, linkClass, PageLinks, PathLink, TargetIdentity } from './shared';

const rowClass = 'flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1';
const mutedClass = 'text-sm text-muted-foreground';
const actionClass = 'ui-control h-auto max-w-full whitespace-normal';
const summaryClass = 'ui-control cursor-pointer content-center text-sm font-medium';

function listAddress({ after, rootsAfter, prefix, ...scope }: PathSearch) {
  return scope;
}

function returnAddress({ namespaceId, ...scope }: PathSearch) {
  return listAddress(scope);
}

function pathFor(binding: PathBinding, root: string | undefined) {
  const qualified = root ? root + '/' + binding.path : binding.path;
  const href = pathHref(
    getLocale(),
    qualified,
    root || binding.namespaceId === ROOT_NAMESPACE_ID ? undefined : binding.namespaceId,
  );
  return { label: qualified, href };
}

function BindingRow({
  bindings,
  binding,
  namespace,
  root,
  open,
}: {
  bindings: readonly PathBinding[] | undefined;
  binding: PathBinding;
  namespace: PathNamespace | null;
  root: string | undefined;
  open: OpenEditor | undefined;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  function edit(action: 'rename' | 'primary' | 'retire') {
    open?.({ action, binding, namespace, root }, opener.current);
  }
  const link = pathFor(binding, root);
  return (
    <li className="flex min-w-0 items-start gap-2 py-2">
      <div className="min-w-0 flex-1">
        <PathLink key={link.href} row binding={binding} compact={!!bindings} {...link} />
        {bindings && <TargetIdentity target={binding.target} bindings={bindings} />}
      </div>
      {open && (
        <ContentActionMenu
          title={m.report_more()}
          contentTitle={link.label}
          triggerRef={opener}
          entries={[
            ...(namespace
              ? [
                  {
                    type: 'item' as const,
                    icon: <Plus />,
                    label: m.paths_add_alias(),
                    onSelect: () => open({ action: 'claim', namespace, target: binding.target, root }, opener.current),
                  },
                ]
              : []),
            { type: 'item', icon: <Pencil />, label: m.library_label_rename(), onSelect: () => edit('rename') },
            ...(binding.primary
              ? []
              : [
                  {
                    type: 'item' as const,
                    icon: <Star />,
                    label: m.paths_set_primary(),
                    onSelect: () => edit('primary'),
                  },
                ]),
            { type: 'destructive', icon: <Trash2 />, label: m.library_remove(), onSelect: () => edit('retire') },
          ]}
        />
      )}
    </li>
  );
}

function Names({
  page,
  viewer,
  namespace,
  root,
  open,
  search,
}: {
  page: PathPage<PathBinding>;
  viewer: string;
  namespace: PathNamespace | null;
  root: string | undefined;
  open: OpenEditor | undefined;
  search: PathSearch;
}) {
  const { after, rootsAfter, ...rest } = search;
  return (
    <>
      <ul className="divide-y">
        {page.items.map((binding) => (
          <BindingRow
            key={binding.path}
            bindings={namespace && !search.targetId ? page.items : undefined}
            binding={binding}
            namespace={namespace}
            root={root}
            open={open}
          />
        ))}
      </ul>
      {!page.items.length && (
        <p role="status" className="py-3 text-sm text-muted-foreground">
          {m.paths_no_matches()}
        </p>
      )}
      <PageLinks
        roots={!namespace}
        section={namespace ? m.paths_names() : m.paths_root_names()}
        viewer={viewer}
        after={namespace ? after : rootsAfter}
        next={page.next}
        href={(cursor) =>
          pathManagerHref(getLocale(), {
            ...rest,
            ...(namespace && rootsAfter ? { rootsAfter } : {}),
            ...(!namespace && after ? { after } : {}),
            ...(cursor ? (namespace ? { after: cursor } : { rootsAfter: cursor }) : {}),
          })
        }
      />
    </>
  );
}

function Entrances({
  target,
  search,
  data,
  open: offered,
}: {
  target: PathTarget;
  search: PathSearch;
  data: Exclude<PathWorkspace, { kind: 'organizations' }>;
  open: OpenEditor | undefined;
}) {
  const router = useRouter();
  const page = data.entrances;
  const open = page?.canEdit ? offered : undefined;
  const primary = page?.items.find((row) => row.primary);
  const add = open && (
    <Button
      className={actionClass}
      type="button"
      variant="outline"
      onClick={(event) => open({ action: 'claim', namespace: null, target, root: undefined }, event.currentTarget)}
    >
      <Plus aria-hidden />
      {m.paths_new_root()}
    </Button>
  );
  if (!page)
    return (
      <p role="status" className={mutedClass}>
        {m.paths_unavailable()}{' '}
        <Button type="button" className={actionClass} variant="outline" onClick={() => void router.invalidate()}>
          {m.settings_retry()}
        </Button>
      </p>
    );
  if (target.family === 'namespace' && !page.items.length && !search.rootsAfter && !page.next) return add;
  return (
    <details className="group min-w-0" open={Boolean(search.rootsAfter) || target.family === 'zone'}>
      <NativeDisclosureSummary className={summaryClass}>
        {m.paths_root_names()}
        {primary && <bdi className="ms-2 font-mono">{primary.path}</bdi>}
      </NativeDisclosureSummary>
      <div className="pb-2">
        <p className={mutedClass}>{m.paths_primary_hint()}</p>
        <Names page={page} viewer={data.viewer} namespace={null} root={undefined} open={open} search={search} />
        {add}
      </div>
    </details>
  );
}

function NamespaceMeta({
  namespace,
  peers,
  details,
}: {
  namespace: PathNamespace;
  peers?: readonly string[] | undefined;
  details?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
      <span>{namespace.visibility === 'public' ? m.settings_privacy_public() : m.settings_privacy_private()}</span>
      <span>{policyName(namespace.policy)}</span>
      {namespace.role !== 'owner' && <span>{accessName(namespace.role)}</span>}
      {(details || peers) && <ResourceIdentifier value={namespace.id} label={m.paths_namespace()} peers={peers} />}
    </div>
  );
}

type Visit = { search: PathSearch; open: OpenEditor; navigate: (search: PathSearch) => Promise<void> };

function Organizations({
  data,
  search,
}: {
  data: Extract<PathWorkspace, { kind: 'organizations' }>;
  search: PathSearch;
}) {
  const { owners, ownerId, ...scope } = returnAddress(search);
  const peers = data.organizations.map((item) => item.id);
  return (
    <>
      <header>
        <Link to="/my/paths" search={scope} className={linkClass}>
          <ArrowLeft className="size-4" aria-hidden />
          {m.managed_your_account()}
        </Link>
        <PageHeading>{m.managed_organizations_title()}</PageHeading>
      </header>
      <ul className="divide-y">
        {data.organizations.map((item) => (
          <li key={item.id} className={rowClass + ' py-2'}>
            <Link className={linkClass} to="/my/paths" search={{ ...scope, ownerId: item.id }}>
              <bdi>{item.displayName || (item.handle ? '@' + item.handle : m.managed_unnamed_organization())}</bdi>
              {item.displayName && item.handle && (
                <bdi dir="ltr" className="font-normal text-muted-foreground">
                  @{item.handle}
                </bdi>
              )}
            </Link>
            {!item.handle && <ResourceIdentifier value={item.id} peers={peers} />}
          </li>
        ))}
      </ul>
      {!peers.length && <p role="status">{m.paths_no_matches()}</p>}
      <PageLinks
        section={m.managed_organizations_title()}
        viewer={data.viewer}
        after={search.after}
        next={data.next}
        href={(after) => pathManagerHref(getLocale(), { ...scope, owners: 'yes', ...(after ? { after } : {}) })}
      />
      <Link to="/accounts" className={linkClass}>
        {m.av_accounts()}
      </Link>
    </>
  );
}

function NamespaceList({
  data,
  search,
  open,
  navigate,
}: Visit & { data: Extract<PathWorkspace, { kind: 'inventory' }> }) {
  const locale = getLocale();
  const target = data.selected ?? selectedTarget(search);
  const scope = returnAddress(search);
  const { ownerId: account, ...personal } = scope;
  const owner = account ? data.accounts[account] : undefined;
  const peers = identityPeers(
    data.namespaces.items,
    (item) => item.id,
    (item) => [item.title, item.visibility, item.policy, item.role],
  );
  return (
    <>
      <header className="space-y-2">
        <PageHeading>{m.paths_heading()}</PageHeading>
        <div className={rowClass}>
          <p className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
            {account ? (
              <a className={linkClass} href={`/${locale}/organizations/${account}`}>
                {owner?.displayName || (owner?.handle ? '@' + owner.handle : m.home_card_organization())}
                {owner && owner.displayName && owner.handle && <bdi dir="ltr">@{owner.handle}</bdi>}
              </a>
            ) : (
              m.managed_your_account()
            )}
            {account && (!owner || !owner.handle) && <ResourceIdentifier value={account} />}
          </p>
          {account ? (
            <Link to="/my/paths" search={personal} className={linkClass}>
              {m.managed_your_account()}
            </Link>
          ) : (
            <Link to="/my/paths" search={{ ...scope, owners: 'yes' }} className={linkClass}>
              {m.managed_organizations_title()}
            </Link>
          )}
        </div>
      </header>
      {target?.family === 'zone' && <Entrances target={target} data={data} open={open} search={search} />}
      <section className="space-y-2">
        <div className={rowClass}>
          <h2 className={headingClass}>{m.paths_namespaces()}</h2>
          <Button
            type="button"
            className={actionClass}
            onClick={(event) =>
              open({ action: 'create', ...(account ? { ownerId: account } : {}) }, event.currentTarget)
            }
          >
            <Plus aria-hidden />
            {m.paths_new_namespace()}
          </Button>
        </div>
        <p className={mutedClass}>{target ? m.paths_pick_namespace() : m.paths_intro()}</p>
        <ul className="divide-y">
          {data.namespaces.items.map((item) => (
            <li key={item.id} className="py-2">
              <Link
                to="/my/paths"
                search={{ ...scope, namespaceId: item.id }}
                aria-label={[
                  item.title,
                  item.visibility === 'public' ? m.settings_privacy_public() : m.settings_privacy_private(),
                  policyName(item.policy),
                  accessName(item.role),
                  ...(peers.has(item.id) ? [shortenIdentifier(item.id, peers.get(item.id))] : []),
                ].join(' · ')}
                className="flex ui-control items-center justify-between gap-3 font-semibold text-destination underline-offset-4 hover:underline"
              >
                <bdi>{item.title}</bdi>
                <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
              </Link>
              <NamespaceMeta namespace={item} peers={peers.get(item.id)} />
            </li>
          ))}
        </ul>
        {!data.namespaces.items.length && (
          <p role="status" className="py-4 text-sm">
            {m.paths_empty()}
          </p>
        )}
        <PageLinks
          section={m.paths_namespaces()}
          viewer={data.viewer}
          after={search.after}
          next={data.namespaces.next}
          href={(after) => pathManagerHref(locale, { ...scope, ...(after ? { after } : {}) })}
        />
      </section>
      <details className="border-t pt-2">
        <NativeDisclosureSummary className={summaryClass}>{m.paths_open_address()}</NativeDisclosureSummary>
        <AddressLookup
          key={data.viewer}
          family="namespace"
          viewer={data.viewer}
          open={(namespaceId) => void navigate({ ...scope, namespaceId })}
        />
      </details>
    </>
  );
}

function SelectedTarget({ target, search }: { target: PathTarget; search: PathSearch }) {
  return (
    <div className={rowClass}>
      <TargetIdentity target={target} />
      <Link
        className={linkClass}
        to="/my/paths"
        search={{
          ...(search.ownerId ? { ownerId: search.ownerId } : {}),
          ...(search.namespaceId ? { namespaceId: search.namespaceId } : {}),
        }}
      >
        {search.namespaceId ? m.refinement_clear() : m.library_subject_clear()}
      </Link>
    </div>
  );
}

function NamespaceDetail({
  AccountChoiceLabel,
  data,
  search,
  open,
  navigate,
}: Visit & {
  AccountChoiceLabel: PathAccounts['AccountChoiceLabel'];
  data: Extract<PathWorkspace, { kind: 'namespace' }>;
}) {
  const { namespace, bindings, entrances } = data;
  const root = entrances?.items.find((item) => item.primary)?.path;
  const target = data.selected ?? selectedTarget(search);
  const canEdit = namespace.role !== 'reader';
  const owner = namespace.role === 'owner';
  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('prefix');
    if (!(input instanceof HTMLInputElement)) return;
    const prefix = input.value.trim();
    if (normalizePathPrefix(prefix, namespace.policy) === null) {
      input.setCustomValidity(m.paths_invalid());
      input.reportValidity();
      return;
    }
    void navigate({ ...listAddress(search), ...(prefix ? { prefix } : {}) });
  }
  return (
    <>
      <header className="space-y-2">
        <Link className={linkClass} to="/my/paths" search={returnAddress(search)}>
          <ArrowLeft aria-hidden className="size-4" />
          {m.paths_namespaces()}
        </Link>
        <div className={rowClass}>
          <PageHeading>{namespace.title}</PageHeading>
          {owner && (
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              onClick={(event) => open({ action: 'update', namespace }, event.currentTarget)}
            >
              <Settings aria-hidden />
              {m.paths_manage()}
            </Button>
          )}
        </div>
        <NamespaceMeta namespace={namespace} details />
        {namespace.ownerId !== data.viewer && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {m.access_role_owner()}{' '}
            {data.accounts[namespace.ownerId] ? (
              <AccountChoiceLabel account={data.accounts[namespace.ownerId]!} />
            ) : (
              <ResourceIdentifier value={namespace.ownerId} />
            )}
          </p>
        )}
        <Entrances
          target={{ family: 'namespace', id: namespace.id, title: namespace.title }}
          search={search}
          data={data}
          open={owner ? open : undefined}
        />
      </header>
      <section className="space-y-2 border-t pt-4">
        <div className={rowClass}>
          <h2 id="path-names" tabIndex={-1} className={headingClass}>
            {target ? m.people_names_heading() : m.paths_names()}
          </h2>
          {canEdit && (
            <Button
              type="button"
              className={actionClass}
              onClick={(event) => open({ action: 'claim', namespace, target, root }, event.currentTarget)}
            >
              <Plus aria-hidden />
              {m.paths_add()}
            </Button>
          )}
        </div>
        {target && <SelectedTarget target={target} search={search} />}
        <form className="flex min-w-0 flex-wrap items-center gap-2" onSubmit={filter}>
          <Input
            type="search"
            onChange={(event) => event.currentTarget.setCustomValidity('')}
            className="ui-control min-w-0 flex-1 basis-36"
            dir="auto"
            name="prefix"
            aria-label={m.paths_filter()}
            placeholder={m.paths_filter()}
            defaultValue={search.prefix}
            maxLength={PATH_MAX_BYTES}
          />
          <Button type="submit" variant="outline" className={actionClass}>
            {m.library_filtered_status_predicate()}
          </Button>
          {search.prefix && (
            <Button
              type="button"
              variant="ghost"
              className={actionClass}
              onClick={() => void navigate(listAddress(search))}
            >
              {m.library_subject_clear()}
            </Button>
          )}
        </form>
        <Names
          page={bindings}
          viewer={data.viewer}
          namespace={namespace}
          root={root}
          open={canEdit ? open : undefined}
          search={search}
        />
      </section>
    </>
  );
}

export function PathsWorkspace({
  people,
  data,
  search,
  navigate,
}: {
  people: PathAccounts;
  data: PathWorkspace;
  search: PathSearch;
  navigate: (search: PathSearch) => Promise<void>;
}) {
  const router = useRouter();
  const nameReturn = useNameReturn('workspace', data);
  const [editing, setEditing] = useState<Editing>();
  const [failedRefresh, setFailedRefresh] = useState(false);
  const pending = useRef<AbortController>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  const open: OpenEditor = (edit, opener) => setEditing({ edit, opener });
  const visit = { search, open, navigate };
  const target = (data.kind !== 'organizations' ? data.selected : null) ?? selectedTarget(search);

  async function save(command: PathCommand, key: string) {
    const request = new AbortController();
    pending.current = request;
    const result = await changePath({
      data: { expectedReader: data.viewer, expectedCredential: data.csrfToken, key, command },
      headers: { 'X-CSRF-Token': data.csrfToken },
      signal: request.signal,
    });
    if (request.signal.aborted) return 403;
    if (result.kind === 'failed') return result.status;
    try {
      if (result.kind === 'created') await navigate({ ...returnAddress(search), namespaceId: result.id });
      else if (
        (command.action === 'claim' || command.action === 'rename') &&
        command.namespaceId !== ROOT_NAMESPACE_ID
      ) {
        const prefix = command.action === 'claim' ? command.path : command.newPath;
        await navigate({ ...listAddress(search), prefix });
      } else if (search.after || search.rootsAfter) await navigate(listAddress(search));
      else await router.invalidate({ sync: true });
    } catch {
      setFailedRefresh(true);
    }
    return 200;
  }
  return (
    <article {...nameReturn} className="mx-auto w-full min-w-0 max-w-3xl space-y-5 pb-12 wrap-anywhere">
      {failedRefresh && (
        <p role="alert">
          {m.paths_unavailable()}{' '}
          <Button
            type="button"
            variant="outline"
            className={actionClass}
            onClick={() =>
              void router.invalidate({ sync: true }).then(
                () => setFailedRefresh(false),
                () => setFailedRefresh(true),
              )
            }
          >
            {m.settings_retry()}
          </Button>
        </p>
      )}
      {target && data.kind !== 'namespace' && <SelectedTarget target={target} search={search} />}
      {data.kind === 'organizations' ? (
        <Organizations data={data} search={search} />
      ) : data.kind === 'inventory' ? (
        <NamespaceList data={data} {...visit} />
      ) : (
        <NamespaceDetail AccountChoiceLabel={people.AccountChoiceLabel} data={data} {...visit} />
      )}
      {editing && data.kind !== 'organizations' && (
        <PathEditor
          people={people}
          accounts={data.accounts}
          viewer={data.viewer}
          editing={editing}
          close={() => setEditing(undefined)}
          save={save}
        />
      )}
    </article>
  );
}
