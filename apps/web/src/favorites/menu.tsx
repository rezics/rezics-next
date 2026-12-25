import type { MenuEntry } from '@rezics/ui/menu';
import { Bookmark } from 'lucide-react';
import { useContext, useMemo, useState, type ReactNode, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { isZoneSubjectId } from '../zones/destinations';
import { websiteSignInHref } from '../session/return-target';
import type { FavoriteCommand } from './contract';
import { useFavoriteAdmission } from './current';
import { SaveDialog, SavedPagesContext } from './save-dialog';
export { SavedPagesContext };

type Save = Extract<FavoriteCommand, { kind: 'save' }>;
type Target = { kind: string; id: string };
type Menu = (entry?: MenuEntry) => ReactNode;

function saveTarget({ kind, id }: Target, threadId?: string): Save | undefined {
  if (kind === 'thread') return { kind: 'save', threadId: id };
  if (kind === 'post' && threadId) return { kind: 'save', threadId, postId: id };
  if (kind === 'zone' || kind === 'realm' || kind === 'subject' || kind === 'collection' || kind === 'conversation')
    return { kind: 'save', resource: { resourceKind: kind, resourceId: id } };
  return;
}

type Location = {
  current: () => boolean;
  triggerRef: RefObject<HTMLButtonElement | null>;
  children: Menu;
};

export function FavoriteMenu({
  target,
  threadId,
  session,
  href,
  ...location
}: Location & {
  target: Target;
  threadId?: string | undefined;
  session: string | undefined;
  href: string | undefined;
}) {
  const preview = useContext(SavedPagesContext);
  const save = useMemo(() => saveTarget(target, threadId), [target.kind, target.id, threadId]);
  if (!save || (!preview && target.kind === 'zone' && !isZoneSubjectId(target.id))) return location.children();
  if (session === 'signed-out' && href)
    return location.children({
      type: 'link',
      icon: <Bookmark />,
      label: m.favorites_save(),
      href: websiteSignInHref(href),
    });
  if (preview && 'resource' in save) return <PickerMenu {...location} save={save} />;
  if (session !== 'signed-in') return location.children();
  return <CurrentFavorite {...location} save={save} />;
}

function CurrentFavorite(props: Location & { save: Save }) {
  const canRead = useFavoriteAdmission('states') === 'available';
  const canSave = useFavoriteAdmission('save') === 'available';
  const canUpdate = useFavoriteAdmission('update') === 'available';
  const canRemove = useFavoriteAdmission('remove') === 'available';
  return canRead && (canSave || canRemove || canUpdate) ? <PickerMenu {...props} /> : props.children();
}

function PickerMenu({ save, current, children, triggerRef }: Location & { save: Save }) {
  const [open, setOpen] = useState<boolean>();
  return (
    <>
      {children({
        type: 'item',
        icon: <Bookmark />,
        label: m.favorites_save(),
        onSelect: () => {
          if (current()) setOpen(true);
        },
      })}
      {open !== undefined && (
        <SaveDialog open={open} onOpenChange={setOpen} save={save} current={current} triggerRef={triggerRef} />
      )}
    </>
  );
}
