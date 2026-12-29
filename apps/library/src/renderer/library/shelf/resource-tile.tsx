import type { BindingLocation, LibraryDesktopApi, LibraryRef, LibraryTargetKind } from '@rezics/library-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { toast } from '@rezics/ui/toaster';
import { ArrowUpRight, ChevronRight, FolderOpen, Link2, ListTree } from 'lucide-react';
import type { ReactNode } from 'react';
import { Failure, useAction } from '../../actions';
import type { ResourceRow, ResourceShelf } from '../../resources';
import { resourceNames, ResourceIcon, useCurrentVisit } from '../../resources/shared';
import { resourceCardId } from '../model/shelf';
import { LibraryArt } from './library-art';
import { resourceSource } from './resource-shortcuts';
import { ShelfCard, type CardPosition } from './shelf-card';

const linkLabels: Partial<Record<LibraryTargetKind, string>> = {
  game: 'Link game',
  minecraft: 'Link instance',
  world: 'Link world',
  tool: 'Link tool',
  repository: 'Link checkout',
  folder: 'Link folder',
  file: 'Link file',
};
const openLabels: Partial<Record<LibraryTargetKind, string>> = {
  game: 'View game',
  minecraft: 'View game',
  world: 'View world',
  tool: 'View tool',
  repository: 'Open checkout',
  folder: 'Open folder',
  file: 'Show in folder',
  link: 'Open page',
  roblox: 'Open Roblox',
};

function resourceAction({ item, preview, ref }: ResourceRow) {
  const target = ref.targetId
    ? item.targets.find((t) => t.id === ref.targetId)
    : item.targets.length === 1
      ? item.targets[0]
      : undefined;
  if (!target) return { label: item.targets.length ? 'Choose target' : 'Details', icon: <ListTree /> };
  const kind = target.kind;
  const address = { ...ref, targetId: target.id };
  if (kind === 'roblox' || kind === 'link')
    return { label: openLabels[kind]!, icon: <ArrowUpRight />, address, immediate: true };
  if (preview?.status === 'linked')
    return {
      label: openLabels[kind]!,
      icon: 'path' in preview.location ? <FolderOpen /> : <ChevronRight />,
      address,
      immediate: true,
    };
  if (preview?.status === 'unbound') return { label: linkLabels[kind]!, icon: <Link2 />, address };
  return { label: preview?.status === 'ambiguous' ? 'Choose copy' : 'Review', icon: <ChevronRight />, address };
}

function sameInstallation(expected: BindingLocation, actual: BindingLocation) {
  return (
    'instanceId' in expected &&
    'instanceId' in actual &&
    expected.kind === actual.kind &&
    expected.instanceId === actual.instanceId &&
    (expected.kind !== 'world' || (actual.kind === 'world' && expected.world === actual.world))
  );
}

function Cover({ row, compact }: { row: ResourceRow; compact: boolean }) {
  const { item } = row;
  if (item.kind === 'game')
    return (
      <LibraryArt
        seed={'resource:' + item.id}
        kind={item.targets.some((t) => t.kind === 'minecraft' || t.kind === 'world') ? 'minecraft' : 'local'}
        compact={compact}
      />
    );
  return (
    <span
      className="item-art"
      data-kind={item.kind}
      data-source={row.ref.scope.startsWith('organization:') ? 'team' : row.ref.scope}
    >
      <svg aria-hidden="true" viewBox="0 0 200 250" preserveAspectRatio="xMidYMid slice">
        <path fill="currentColor" opacity=".22" d="M0 0H200V45L0 185Z" />
        <path fill="currentColor" opacity=".19" d="M0 0H200L0 104Z" />
        <path fill="currentColor" opacity=".24" d="M0 0H115L0 48Z" />
        <path fill="currentColor" opacity=".23" d="M200 250H0L200 147Z" />
        <path fill="currentColor" opacity=".56" d="M200 250H39L200 198Z" />
        <g fill="none" stroke="white" opacity=".27">
          <path d="M-10 130 210 19M-10 147 210 36M-10 238 210 127" />
          <circle cx="100" cy="118" r="80" />
          <circle cx="100" cy="118" r="88" />
        </g>
      </svg>
      <ResourceIcon kind={item.kind} />
    </span>
  );
}

export function ResourceTile({
  api,
  row,
  position,
  shelf,
  actions,
  inspect,
}: {
  api: LibraryDesktopApi;
  row: ResourceRow;
  position: CardPosition;
  shelf: ResourceShelf;
  actions: ReactNode;
  inspect: (location: BindingLocation, returnId: string) => void;
}) {
  const { item, ref, preview } = row;
  const target = item.targets.find((t) => t.id === ref.targetId);
  const action = useAction();
  const visit = useCurrentVisit();
  const id = resourceCardId(ref);
  const { label, icon, address, immediate } = resourceAction(row);
  const source = resourceSource(
    ref,
    shelf.rows.map(({ ref }) => ref.scope),
  );
  const peers = shelf.rows
    .filter((peer) => peer.item.name === item.name && peer.ref.scope === ref.scope)
    .map((peer) => peer.item.id);
  const disambiguator = peers.some((value) => value !== item.id) ? shortenIdentifier(item.id, peers) : undefined;
  const name = [item.name, target?.name, disambiguator].filter(Boolean).join(' · ');
  const links = preview?.status === 'targets' ? preview.linked : [];
  const part = links.length === 1 ? item.targets.find((t) => t.id === links[0]) : undefined;
  const summary =
    target || item.targets.length <= 1
      ? undefined
      : part
        ? part.name + ' linked'
        : links.length
          ? links.length + ' linked'
          : item.targets.length + ' targets';
  const provider =
    item.targets.every((t) => t.kind === 'roblox') && item.targets.length
      ? 'Roblox'
      : item.targets.some((t) => t.kind === 'minecraft' || t.kind === 'world')
        ? 'Minecraft'
        : resourceNames[item.kind];
  function activate(trigger: HTMLButtonElement) {
    if (!immediate || !address) return shelf.open(address ?? ref, trigger);
    const pinned: LibraryRef = { ...address, revision: item.revision };
    const linked = preview?.status === 'linked' ? preview : undefined;
    void action.run(async () => {
      const outcome = await api.open({ ref: pinned, ...(linked && { bindingId: linked.bindingId }) });
      if (!visit.current || outcome.status === 'cancelled') return;
      if (outcome.status === 'opened') {
        toast.add({
          title:
            provider === 'Roblox'
              ? 'Opened the Roblox page. Join from Roblox.'
              : item.targets[0]?.kind === 'file'
                ? 'File revealed in its folder.'
                : 'Opened ' + item.name,
        });
        return;
      }
      if (outcome.status === 'inspect' && linked && sameInstallation(linked.location, outcome.location)) {
        inspect(outcome.location, id);
        return;
      }
      toast.add({ title: 'Check the current destination before opening.' });
      shelf.open(address, trigger);
    });
  }
  return (
    <ShelfCard
      {...position}
      label={name}
      id={id}
      actions={actions}
      cover={<Cover row={row} compact={position.compact} />}
      open={(trigger) => shelf.open(ref, trigger)}
      primary={{ label, icon, disabled: action.pending, run: activate }}
      issue={<Failure error={action.error} reveal />}
    >
      <strong>
        <bdi>{item.name}</bdi>
      </strong>
      {(target || disambiguator) && (
        <small className="installation-id">{[target?.name, disambiguator].filter(Boolean).join(' · ')}</small>
      )}
      <MetaLine className="muted" items={[provider, source, summary]} />
    </ShelfCard>
  );
}
