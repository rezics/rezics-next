import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronRightIcon, CopyIcon, ExternalLinkIcon, LinkIcon, PencilIcon } from 'lucide-react';
import {
  libraryLink,
  type LibraryRef,
  type LibraryResource,
  type LibraryTarget,
  type LibraryWrite,
} from '@rezics/library-contract';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { compareCollectionTitles } from '../collections/collection-comparison';
import { follow, kindNames, link, muted, Notice, resourceHref, useRead } from './common';
import { Editor } from './editor';
import { UsedBy, type UsageNavigation } from './used-by';
import type { Access } from './operations';
import { CatalogueName } from '../library-identity-fields';

function Share({ access, selection, revision }: { access: Access; selection: LibraryRef; revision: number }) {
  const [notice, setNotice] = useState<{ link: string; copied: boolean }>();
  const { scope, resourceId, targetId } = selection;
  const live = { scope, resourceId, ...(targetId ? { targetId } : {}) };
  async function copy(ref: LibraryRef) {
    if (!access.current()) return;
    const link = libraryLink(ref);
    try {
      await navigator.clipboard.writeText(link);
      if (access.current()) setNotice({ link, copied: true });
    } catch {
      if (access.current()) setNotice({ link, copied: false });
    }
  }
  return (
    <section className="grid min-w-0 gap-2 border-t pt-4">
      <h3 className="font-semibold">{m.library_resource_handoff()}</h3>
      <p className={muted}>
        {scope === 'personal' ? m.library_resource_private() : m.library_resource_members()}{' '}
        {m.library_resource_desktop()}
      </p>
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button type="button" variant="outline" className="ui-control" onClick={() => copy(live)}>
          <LinkIcon aria-hidden />
          {m.library_resource_live()}
        </Button>
        <Button type="button" variant="outline" className="ui-control" onClick={() => copy({ ...live, revision })}>
          <CopyIcon aria-hidden />
          {m.library_resource_pin({ revision })}
        </Button>
      </div>
      {notice && (
        <div role="status" className="grid min-w-0 gap-2 text-sm">
          {notice.copied ? m.search_share_copied() : m.link_copy_manual()}
          <Input
            readOnly
            dir="ltr"
            value={notice.link}
            aria-label={m.library_collection_copy()}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      )}
    </section>
  );
}

function WebDestination({ url, access }: { url: string; access: Access }) {
  const target = new URL(url);
  return (
    <a
      href={target.href}
      rel="noopener noreferrer"
      target="_blank"
      className={link}
      onClick={(event) => {
        if (!access.current()) event.preventDefault();
      }}
    >
      <ExternalLinkIcon className="size-4 shrink-0" aria-hidden />
      <bdi dir="ltr" className="wrap-anywhere">
        {target.host}
        {target.pathname}
      </bdi>
    </a>
  );
}

function Component({ access, selection, id }: { access: Access; selection: LibraryRef; id: string }) {
  const { scope } = selection;
  const { result, retry, status } = useRead(access, { op: 'get', scope, id });
  if (!result) return <Notice retry={retry} status={status} />;
  const repository = result.value;
  if (repository?.kind !== 'repository') return <p role="alert">{m.library_resource_missing_repository()}</p>;
  const url = repository.targets.find((target) => target.kind === 'repository')?.url;
  return (
    <div className="grid min-w-0 justify-items-start">
      <a
        className={link + ' underline'}
        href={resourceHref({ scope, ref: { scope, resourceId: id } })}
        target="_blank"
        rel="noopener noreferrer"
      >
        {m.library_resource_repository()} · <bdi>{repository.name}</bdi>
      </a>
      {url && <WebDestination url={url} access={access} />}
    </div>
  );
}

function Target({ access, selection, target }: { access: Access; selection: LibraryRef; target: LibraryTarget }) {
  return (
    <div className="grid min-w-0 justify-items-start gap-1">
      <span className={muted}>{kindNames[target.kind]()}</span>
      <h2 className="text-2xl font-semibold">
        <bdi>{target.name}</bdi>
      </h2>
      {target.url && <WebDestination url={target.url} access={access} />}
      {target.kind === 'roblox' && <p className={muted}>{m.library_resource_roblox_help()}</p>}
      {target.relativePath && (
        <code dir="ltr" className="text-sm wrap-anywhere">
          {target.relativePath}
        </code>
      )}
      {target.repositoryId && <Component access={access} selection={selection} id={target.repositoryId} />}
    </div>
  );
}

export function Detail({
  access,
  selection,
  editable,
  navigation,
  complete,
  onCopy,
}: {
  access: Access;
  selection: LibraryRef;
  editable: boolean;
  navigation: UsageNavigation;
  complete: (change: LibraryWrite) => void;
  onCopy: (resource: LibraryResource) => void;
}) {
  const { navigate } = navigation;
  const { scope, resourceId, targetId, revision } = selection;
  const [editing, edit] = useState(false);
  const { result, status, retry } = useRead(access, { op: 'get', scope, id: resourceId });
  if (!result) return <Notice retry={retry} status={status} />;
  const row = result.value;
  const target = row?.targets.find(({ id }) => id === targetId);
  const unavailablePin = revision !== undefined && row?.revision !== revision;
  if (!row || unavailablePin || (targetId && !target)) {
    const current = { scope, ref: { scope, resourceId, ...(targetId ? { targetId } : {}) } };
    return (
      <div>
        <p role="alert">
          {unavailablePin
            ? m.library_resource_missing_pin({ revision })
            : targetId && row
              ? m.library_resource_missing_target()
              : m.library_resource_missing()}
        </p>
        {unavailablePin && row && (
          <a
            className={link + ' underline'}
            href={resourceHref(current)}
            onClick={(event) => follow(event, () => navigate(current))}
          >
            {m.library_resource_view_latest()}
          </a>
        )}
      </div>
    );
  }
  if (editing && editable && !revision)
    return (
      <Editor
        access={access}
        scope={scope}
        resource={row}
        selected={targetId}
        cancel={() => {
          edit(false);
          retry();
        }}
        complete={complete}
      />
    );
  const distinctions = compareCollectionTitles(
    row.targets.map(({ id, name, relativePath, url }) => ({ id, title: name, description: relativePath || url })),
  );
  const parent = { scope, ref: { scope, resourceId, ...(revision ? { revision } : {}) } };
  return (
    <section className="grid min-w-0 gap-5">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="grid min-w-0 gap-1">
          <p className={muted}>
            {kindNames[row.kind]()} ·{' '}
            {revision
              ? m.library_resource_pinned({ revision })
              : m.library_resource_revision({ revision: row.revision })}
          </p>
          {target ? (
            <a
              href={resourceHref(parent)}
              className={link + ' underline'}
              onClick={(event) => follow(event, () => navigate(parent))}
            >
              <bdi>{row.name}</bdi>
            </a>
          ) : (
            <h2 className="text-2xl font-semibold">
              <bdi>{row.name}</bdi>
            </h2>
          )}
        </div>
        {editable && !revision && (
          <Button type="button" variant="outline" className="ui-control" onClick={() => edit(true)}>
            <PencilIcon aria-hidden />
            {m.library_collection_edit()}
          </Button>
        )}
      </div>
      {target ? (
        <Target access={access} target={target} selection={selection} />
      ) : (
        <>
          {row.description && (
            <p className="whitespace-pre-wrap">
              <bdi>{row.description}</bdi>
            </p>
          )}
          {!!row.tags?.length && <p className={muted}>{row.tags.join(' · ')}</p>}
          {row.subjectId && (
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
              <a className={link + ' underline'} href={`/${getLocale()}/subjects/${row.subjectId}`}>
                {m.publication_work_link()}
              </a>
              <CatalogueName id={row.subjectId} />
            </div>
          )}
          {!!row.targets.length && (
            <div>
              <h3 className="font-semibold">{m.library_resource_targets()}</h3>
              <ul className="divide-y">
                {row.targets.map((item) => {
                  const to = { scope, ref: { ...parent.ref, targetId: item.id } };
                  return (
                    <li key={item.id}>
                      <a
                        href={resourceHref(to)}
                        onClick={(event) => follow(event, () => navigate(to))}
                        className="flex min-h-12 items-center justify-between gap-3 rounded-md px-2 py-3 hover:bg-muted"
                      >
                        <span className="grid min-w-0 gap-1">
                          <bdi className="font-medium">{distinctions.get(item.id)?.label ?? item.name}</bdi>
                          <span className={muted}>
                            {kindNames[item.kind]()}
                            {item.relativePath
                              ? ' · ' + item.relativePath
                              : item.url
                                ? ' · ' + new URL(item.url).host
                                : ''}
                          </span>
                        </span>
                        <ChevronRightIcon aria-hidden className="size-4 shrink-0" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
      {row.kind === 'repository' && (!target || target.kind === 'repository') && (
        <UsedBy access={access} repository={selection} navigation={navigation} />
      )}
      <Share access={access} selection={selection} revision={row.revision} />
      {!target && scope === 'personal' && editable && (
        <Button className="ui-control justify-self-start" type="button" variant="outline" onClick={() => onCopy(row)}>
          {m.library_resource_copy_to_team()}
        </Button>
      )}
      <NativeDisclosure label={m.collection_reading_inspect()} className={muted}>
        <ResourceIdentifier full value={row.id} label={row.name} />
        {target && <ResourceIdentifier full value={target.id} label={target.name} />}
      </NativeDisclosure>
    </section>
  );
}
