import type { CollectionCapability } from '@rezics/definitions';
import { capabilityLabels } from '../collection-capabilities';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Eye } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { CollectionMemberList } from './collection-editor';
import type { CollectionIntroduction } from '../collection-introduction';
import { IntroductionPreview } from './collection-introduction-preview';
import type { EditableCollectionPage } from '../reader/collection-load';
import type { CollectionMember, CollectionVisibility } from '../../reads';
import { visibilityLabel, visibilityNote } from './collection-visibility-field';

/** Inspect the loaded draft in place. Only the separately admitted visitor view can show public disclosure. */
export function CollectionDraftPreview({
  page,
  title,
  capabilities,
  description,
  introduction,
  disabled,
  visibility,
  members,
}: {
  page: EditableCollectionPage;
  title: string;
  capabilities: CollectionCapability[];
  description: string;
  introduction: CollectionIntroduction | undefined;
  disabled: boolean;
  visibility: CollectionVisibility;
  members: readonly CollectionMember[];
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        ref={trigger}
        disabled={disabled}
        type="button"
        variant="ghost"
        className="ui-control max-sm:size-11 max-sm:px-0"
        title={m.collection_lists_preview()}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(true)}
      >
        <Eye aria-hidden />
        <span className="max-sm:sr-only">{m.collection_lists_preview()}</span>
      </Button>
      <ResponsiveDialog
        id={id}
        title={m.collection_lists_preview()}
        description={m.collection_lists_preview_scope()}
        open={open}
        onOpenChange={setOpen}
        closeLabel={m.library_destination_close()}
        finalFocus={() => trigger.current ?? false}
      >
        {open && (
          <div className="min-w-0 space-y-3 wrap-anywhere" data-collection-draft-preview>
            <header className="space-y-2">
              <h2 className="text-xl font-semibold">{title || m.library_collection_title()}</h2>
              <p className="text-sm text-muted-foreground">
                <strong className="font-semibold text-foreground">{visibilityLabel(visibility)}</strong>
                {' · '}
                {visibilityNote(visibility)}
              </p>
              {capabilities.length > 0 && <p className="text-sm">{capabilityLabels(capabilities)}</p>}
              {description && <p className="whitespace-pre-wrap">{description}</p>}
              <IntroductionPreview value={introduction} />
            </header>
            {members.length ? (
              <CollectionMemberList
                members={members}
                firstPage={page.firstPage}
                editing={false}
                draftPreview
                typeRatios={page.typeRatios}
                listPresentations={page.listPresentations}
                comparisonDefinitions={page.comparisonDefinitions}
              />
            ) : (
              <p>{m.collection_choice_no_loaded_members()}</p>
            )}
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
