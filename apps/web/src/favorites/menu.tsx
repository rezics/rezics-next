import {
  libraryCollectionTarget,
  isCollectionTarget,
  isCollectionTargetFamily,
  type CollectionTarget,
} from '@rezics/operations/resource';
import type { MenuEntry } from '@rezics/ui/menu';
import { Bookmark, FolderPlus } from 'lucide-react';
import { useContext, useState, type ReactNode, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { websiteSignInHref } from '../session/return-target';
import { SaveDialog, SavedPagesContext } from './save-dialog';
import { announceSavedLink, BookmarkIcon, useBookmark, type BookmarkBatch } from './toggle';
import { useOperationAdmission } from '../kernel/exposure';

type Location = {
  current: () => boolean;
  triggerRef: RefObject<HTMLButtonElement | null>;
  children: (entries?: MenuEntry[]) => ReactNode;
  source?: string | undefined;
  bookmarkState?: BookmarkBatch | undefined;
  readState?: boolean | undefined;
};
type Props = Location & { target: CollectionTarget; listOnly: boolean };

export function FavoriteMenu({
  target: { kind, id },
  mode,
  session,
  href,
  ...location
}: Location & {
  target: { kind: string; id: string };
  mode?: 'collection' | 'none' | undefined;
  session: string | undefined;
  href: string | undefined;
}) {
  const preview = useContext(SavedPagesContext);
  if (mode === 'none') return location.children();
  const target =
    kind === 'collection' ? libraryCollectionTarget(id) : isCollectionTargetFamily(kind) ? { family: kind, id } : null;
  if (!target || (!preview && !isCollectionTarget(target))) return location.children();
  const props = { ...location, target, listOnly: mode === 'collection' };
  if (session === 'signed-out' && href)
    return location.children(
      props.listOnly
        ? []
        : [{ type: 'link', icon: <Bookmark />, label: m.favorites_save(), href: websiteSignInHref(href) }],
    );
  if (preview && kind !== 'thread' && kind !== 'post') {
    const key = kind + ':' + id;
    const saved = preview.saved.has(key);
    return (
      <Actions
        {...props}
        add
        bookmark={{
          confirmation: null,
          saved,
          available: true,
          disabled: false,
          label: saved ? m.favorites_saved() : m.favorites_save(),
          toggle: () => {
            if (!location.current()) return;
            preview.change(key, saved ? undefined : 'private');
            announceSavedLink(saved, location.source, saved ? undefined : 'private');
          },
        }}
      />
    );
  }
  return session === 'signed-in' ? <Current {...props} /> : location.children();
}

function Current(props: Props) {
  const add = useOperationAdmission('collection_member.create', undefined, true) === 'available';
  return props.listOnly ? <Actions {...props} add={add} /> : <BookmarkActions {...props} add={add} />;
}
function BookmarkActions(props: Props & { add: boolean }) {
  const bookmark = useBookmark(props.target, props.current, {
    source: props.source,
    triggerRef: props.triggerRef,
    batch: props.bookmarkState,
    readState: props.readState,
  });
  return <Actions {...props} bookmark={bookmark} />;
}
function Actions({
  target,
  current,
  children,
  triggerRef,
  source,
  bookmark,
  add,
}: Props & { bookmark?: ReturnType<typeof useBookmark>; add: boolean }) {
  const [open, setOpen] = useState<boolean>();
  const entries: MenuEntry[] = [];
  if (bookmark?.available)
    entries.push({
      type: 'item',
      icon: <BookmarkIcon saved={bookmark.saved} />,
      keepOpen: bookmark.saved === undefined,
      label: bookmark.saved ? m.favorites_unsave_link() : bookmark.label,
      disabled: bookmark.disabled,
      onSelect: bookmark.toggle,
    });
  if (add)
    entries.push({
      type: 'item',
      icon: <FolderPlus />,
      label: m.favorites_save_to(),
      onSelect: () => {
        if (current()) setOpen(true);
      },
    });
  return (
    <>
      {children(entries)}
      {bookmark?.confirmation}
      {open !== undefined && (
        <SaveDialog
          source={source}
          open={open}
          onOpenChange={setOpen}
          target={target}
          current={current}
          triggerRef={triggerRef}
        />
      )}
    </>
  );
}
