import { collectionItemCount } from '../../shell/collection-item-count';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import type { ChooserCollectionRow } from '../subject-collection-journey/model';

const buttonClass = 'ui-control min-w-0';

/** Read the supplied destination without hydrating or deriving any additional facts. */
export function ReceivedCollectionDetails({
  row,
  countStale = false,
  href,
  canChoose,
  onChoose,
  finalFocus,
  onClose,
}: {
  row: ChooserCollectionRow;
  countStale?: boolean;
  href: string;
  canChoose: boolean;
  onChoose: () => void;
  finalFocus: () => HTMLElement | false;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);

  const visibility =
    row.visibility === 'public'
      ? m.library_destination_public()
      : row.visibility === 'unlisted'
        ? m.library_destination_unlisted()
        : row.visibility === 'private'
          ? m.library_destination_private()
          : m.library_destination_visibility_unknown();
  const visibilityMeaning =
    row.visibility === 'public'
      ? m.library_destination_public_meaning()
      : row.visibility === 'unlisted'
        ? m.library_destination_unlisted_meaning()
        : row.visibility === 'private'
          ? m.library_destination_private_meaning()
          : null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        data-collection-inspection
        showCloseButton={false}
        initialFocus={heading}
        finalFocus={finalFocus}
        className="max-h-[85dvh] min-w-0 gap-3 overflow-y-auto wrap-anywhere"
      >
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">{m.library_destination_heading()}</p>
            <DialogTitle render={<h4 />} ref={heading} tabIndex={-1} className="font-medium">
              {row.title}
            </DialogTitle>
          </div>
          <Button type="button" variant="outline" className={buttonClass} onClick={onClose}>
            {m.library_destination_close()}
          </Button>
        </div>
        {row.description && <p className="whitespace-pre-line">{row.description}</p>}
        <a
          href={href}
          className={buttonVariants({
            variant: 'link',
            className: 'ui-control h-auto max-w-full px-0 whitespace-normal',
          })}
        >
          {m.library_subject_chooser_find()}
        </a>
        <dl className="min-w-0 space-y-3">
          <div>
            <dt className="text-muted-foreground">{m.library_destination_curator()}</dt>
            <dd className="min-w-0">
              {row.curator?.displayName || row.curator?.handle ? (
                <>
                  {row.curator.displayName ? <span className="block">{row.curator.displayName}</span> : null}
                  {row.curator.handle ? <span className="block">@{row.curator.handle}</span> : null}
                </>
              ) : (
                m.library_destination_curator_unavailable()
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{m.library_destination_visibility()}</dt>
            <dd>
              <span className="block font-medium">{visibility}</span>
              {visibilityMeaning ? <span className="block">{visibilityMeaning}</span> : null}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{m.library_destination_members()}</dt>
            <dd>
              {countStale || row.memberCount === undefined ? (
                m.discovery_count_unavailable()
              ) : (
                <>
                  <span className="block font-medium">{collectionItemCount(row.memberCount)}</span>
                  <span className="block">{m.library_destination_member_meaning()}</span>
                </>
              )}
            </dd>
          </div>
        </dl>
        <p className="text-muted-foreground">{m.library_destination_add_meaning()}</p>
        <Button type="button" variant="outline" className={buttonClass} disabled={!canChoose} onClick={onChoose}>
          {m.library_destination_choose()}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
