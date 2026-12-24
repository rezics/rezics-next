import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { m } from '../paraglide/messages.js';
import type { CollectionMember } from './reads';
import { pageText } from '../features/pages/shared';
import { libraryTitleValue } from './title';
import { getLocale } from '../paraglide/runtime.js';

export function removalIdentity(members: readonly CollectionMember[], id: string) {
  const index = members.findIndex((member) => member.id === id);
  const member = members[index];
  const title = member?.subject
    ? pageText(libraryTitleValue(member.subject.label), getLocale()).text || m.subject_value_unlabelled()
    : m.library_subject_unavailable();
  return {
    label: member ? m.library_member_original_position({ title, position: index + 1 }) : title,
    note: member?.subject ? member.note : null,
  };
}

export function RemovedItem({ item }: { item: ReturnType<typeof removalIdentity> }) {
  return (
    <div className="min-w-0 text-sm wrap-anywhere">
      <p className="font-medium">{item.label}</p>
      {item.note && <p className="line-clamp-2 text-muted-foreground">{item.note}</p>}
    </div>
  );
}

export function CollectionBatchRemoveConfirmation({
  open,
  members,
  ids,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  members: readonly CollectionMember[];
  ids: string[];
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const count = ids.length;
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-h-[95dvh] gap-4 overflow-y-auto" data-collection-removal-confirmation>
        <AlertDialogHeader className="place-items-start text-start">
          <AlertDialogTitle>
            {m.library_collection_remove_selected()} · {count}
          </AlertDialogTitle>
          <AlertDialogDescription>{m.library_collection_undo_note()}</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="max-h-[40dvh] min-w-0 divide-y overflow-y-auto overscroll-contain">
          {ids.map((id) => (
            <li key={id} className="py-2">
              <RemovedItem item={removalIdentity(members, id)} />
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel className="ui-control">{m.library_collection_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            className="ui-control"
            variant="destructive"
            disabled={count < 1 || count > 100}
            onClick={onConfirm}
          >
            {m.library_collection_save()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
