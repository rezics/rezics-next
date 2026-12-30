import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { isLibraryScope, type LibraryResource, type LibraryScope, type LibraryWrite } from '@rezics/library-contract';
import { ArrowLeftIcon, ChevronDownIcon, PlusIcon } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { PageHeading } from '../../shell/page-heading';
import { Browse, type Search } from './browse';
import {
  first,
  follow,
  link,
  muted,
  Notice,
  Pages,
  resourceHref,
  useRead,
  type Address,
  type Navigate,
} from './common';
import { Detail } from './detail';
import { Editor } from './editor';
import { UsedBy, type UsageBookmark } from './used-by';
import type { Access, Team } from './operations';

function teamName(team: Team) {
  return [team.displayName, team.handle ? '@' + team.handle : team.id].filter(Boolean).join(' · ');
}

function TeamAddress({ navigate }: { navigate: Navigate }) {
  const [input, setInput] = useState('');
  const scope = `organization:${input.trim()}`;
  return (
    <NativeDisclosure label={m.acctdirectory_organization_id()}>
      <form
        className="flex min-w-0 items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (isLibraryScope(scope)) navigate({ scope });
        }}
      >
        <Input
          aria-label={m.acctdirectory_organization_id()}
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
          maxLength={36}
          value={input}
          onChange={(event) => setInput(event.target.value)}
        />
        <Button type="submit" disabled={!isLibraryScope(scope)} className="ui-control">
          {m.collection_lists_go()}
        </Button>
      </form>
    </NativeDisclosure>
  );
}

function TeamChoices({
  access,
  choose,
  copy = false,
}: {
  access: Access;
  choose: (team: Team) => void;
  copy?: boolean;
}) {
  const [position, move] = useState(first);
  const { result, retry, status } = useRead(access, {
    op: 'teams',
    ...(position.cursor ? { cursor: position.cursor } : {}),
  });
  if (!result) return <Notice status={status} retry={retry} restart={() => move(first())} />;
  const { items, next } = result.value;
  return (
    <div className="min-w-0">
      {!items.length && (
        <p role="status" className={muted}>
          {next
            ? m.library_resource_continue()
            : position.cursor
              ? m.library_resource_no_results()
              : m.managed_no_organizations()}
        </p>
      )}
      <ul className="divide-y">
        {items.map((team) => (
          <li key={team.id}>
            <button
              type="button"
              className="flex min-h-11 w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-md p-2 text-start text-sm hover:bg-muted disabled:text-muted-foreground"
              disabled={copy && !team.owner}
              onClick={() => choose(team)}
            >
              <bdi className="font-medium">{teamName(team)}</bdi>
              {team.owner ? m.managed_owner() : m.managed_member()}
            </button>
          </li>
        ))}
      </ul>
      <Pages label={m.managed_organizations_title()} position={position} move={move} next={next} />
    </div>
  );
}

type Props = { address: Address; access: Access; navigate: Navigate; navigation: ReactNode };

export function Resources({ address, access: original, navigate, navigation }: Props) {
  const [lost, revoke] = useState(false);
  const [attempt, restart] = useState(0);
  const access = useMemo<Access>(() => {
    let active = true;
    const current = () => active && original.current();
    return {
      ...original,
      current,
      async send(request, signal) {
        const result = await original.send(request, signal);
        if (!signal.aborted && current() && result.op === 'failed' && [401, 403].includes(result.status)) {
          active = false;
          revoke(true);
        }
        return result;
      },
    };
  }, [original, attempt]);
  if (lost)
    return (
      <article className="mx-auto grid w-full max-w-3xl min-w-0 gap-4 px-4 py-5">
        <header className="flex items-center gap-2">
          {navigation}
          <PageHeading>{m.library_resources()}</PageHeading>
        </header>
        <Notice
          status={403}
          retry={() => {
            restart((i) => i + 1);
            revoke(false);
          }}
        >
          {m.library_resource_denied()}
        </Notice>
        <a className={link} href={resourceHref({ scope: 'personal' })}>
          {m.library_resource_personal()}
        </a>
      </article>
    );
  return <ResourceVisit address={address} access={access} navigate={navigate} navigation={navigation} />;
}

function ResourceVisit({ address, access, navigate, navigation }: Props) {
  const { scope } = address;
  const [search, update] = useState<Search>(first);
  const returning = useRef<string | null>(null);
  const [choosing, toggle] = useState(false);
  const team = useRead(access, scope.startsWith('organization:') ? { op: 'team', id: scope.slice(13) } : null);
  const [copy, setCopy] = useState<{ resource: LibraryResource; team?: Team }>();
  const [creating, create] = useState(false);
  const [version, reload] = useState(0);
  const ref = address.ref;
  const destination = ref && resourceHref(address);
  const [bookmark, remember] = useState<UsageBookmark>();
  const repository = bookmark && { scope, ref: bookmark.repository };
  const atRepository = repository && resourceHref(repository) === destination;
  const returnTo =
    !atRepository && bookmark && ref?.resourceId === bookmark.selected.resourceId ? repository : undefined;
  useEffect(() => {
    if (!atRepository && !returnTo) remember(undefined);
    if (ref) returning.current = ref.resourceId;
    create(false);
    setCopy(undefined);
    toggle(false);
  }, [destination]);
  const personal = scope === 'personal';
  const canEdit = access.writable && (personal || team.result?.value.owner === true);
  const browse = { scope };
  const go = (address: Address) => {
    if (access.current()) navigate(address);
  };
  function complete(write: LibraryWrite) {
    const restart = ({ query, kind }: Search) => ({
      ...first(),
      ...(query ? { query } : {}),
      ...(kind ? { kind } : {}),
    });
    update(restart);
    if (bookmark && scope === write.scope) remember({ ...bookmark, search: restart(bookmark.search) });
    if (!write.draft) {
      returning.current = null;
      go(returnTo ?? browse);
      return;
    }
    const selected = ref?.targetId;
    const targetId = selected && write.draft.targets.some(({ id }) => id === selected) ? selected : null;
    const detail = { scope: write.scope, resourceId: write.id, ...(targetId ? { targetId } : {}) };
    const next = { scope: write.scope, ref: detail };
    if (resourceHref(next) !== destination) go(next);
    else reload((n) => n + 1);
  }
  const teamInfo = team.result?.value;
  return (
    <article className="mx-auto grid w-full max-w-3xl min-w-0 gap-5 px-3 py-5 wrap-anywhere sm:px-6 sm:py-8">
      <header className="flex min-w-0 flex-wrap items-center gap-2">
        {navigation}
        <PageHeading className="me-auto text-2xl sm:text-3xl">{m.library_resources()}</PageHeading>
        {!creating && !ref && canEdit && (
          <Button
            type="button"
            className="ui-control"
            onClick={() => {
              toggle(false);
              create(true);
            }}
          >
            <PlusIcon aria-hidden />
            {m.library_resource_new()}
          </Button>
        )}
      </header>
      <div className="min-w-0 border-b pb-2">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          {ref && !copy && (
            <a
              className={link}
              href={resourceHref(returnTo ?? browse)}
              onClick={(event) => follow(event, () => go(returnTo ?? browse))}
            >
              <ArrowLeftIcon className="size-4" aria-hidden />
              {returnTo ? m.library_resource_back_repository() : m.library_resource_back()}
            </a>
          )}
          {!ref && !creating ? (
            <Button
              type="button"
              variant="ghost"
              className="ui-control h-auto min-w-0 max-w-full whitespace-normal"
              aria-expanded={choosing}
              onClick={() => toggle(!choosing)}
            >
              <bdi>{personal ? m.library_resource_personal() : teamInfo ? teamName(teamInfo) : scope.slice(13)}</bdi>
              <ChevronDownIcon aria-hidden />
            </Button>
          ) : (
            <span className={muted}>
              {copy?.team ? (
                teamName(copy.team)
              ) : personal ? (
                m.library_resource_personal()
              ) : teamInfo ? (
                teamName(teamInfo)
              ) : (
                <ResourceIdentifier value={scope.slice(13)} />
              )}
            </span>
          )}
        </div>
        {team.status && (
          <Notice retry={team.retry} status={team.status}>
            {m.managed_unavailable_text()}
          </Notice>
        )}
        {choosing && !ref && !creating && (
          <div className="my-2 grid min-w-0 gap-2">
            {!personal && (
              <a className={link} href={resourceHref({ scope: 'personal' })}>
                {m.library_resource_personal()}
              </a>
            )}
            <h2 className="text-sm font-semibold">{m.managed_organizations_title()}</h2>
            <TeamAddress navigate={go} />
            <TeamChoices
              access={access}
              choose={(team) => {
                toggle(false);
                go({ scope: `organization:${team.id}` });
              }}
            />
          </div>
        )}
      </div>
      {copy && !copy.team ? (
        <div className="grid min-w-0 gap-3">
          <h2 className="text-xl font-semibold">
            {m.library_resource_copy_to_team()} · <bdi>{copy.resource.name}</bdi>
          </h2>
          <p className={muted}>{m.library_resource_copy_review()}</p>
          {copy.resource.kind === 'repository' && (
            <div>
              <p className={muted}>{m.library_resource_copy_repository()}</p>
              <UsedBy access={access} repository={{ scope, resourceId: copy.resource.id }} />
            </div>
          )}
          <TeamChoices access={access} copy choose={(team) => setCopy({ ...copy, team })} />
          <Button
            type="button"
            className="ui-control justify-self-start"
            variant="outline"
            onClick={() => setCopy(undefined)}
          >
            {m.library_copy_cancel()}
          </Button>
        </div>
      ) : creating || copy?.team ? (
        <Editor
          access={access}
          scope={copy?.team ? `organization:${copy.team.id}` : scope}
          {...(copy ? { source: copy.resource } : {})}
          cancel={() => {
            create(false);
            setCopy(undefined);
          }}
          complete={complete}
        />
      ) : ref ? (
        <Detail
          key={JSON.stringify([destination, version])}
          access={access}
          selection={ref}
          editable={canEdit}
          navigation={{ bookmark: atRepository ? bookmark : undefined, remember, navigate: go }}
          complete={complete}
          onCopy={(resource) => setCopy({ resource })}
        />
      ) : (
        <Browse
          access={access}
          scope={scope}
          search={search}
          update={update}
          navigate={go}
          returning={returning.current}
        />
      )}
    </article>
  );
}
