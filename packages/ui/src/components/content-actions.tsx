import type { ComponentProps, ReactNode, Ref } from 'react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EllipsisIcon, FlagIcon, LinkIcon, LoaderCircleIcon } from 'lucide-react';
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
import { Button } from '@rezics/ui/shadcn/button';
import { Menu, type MenuEntry } from './menu.tsx';
import {
  ReportDialog,
  type ReportDialogLabels,
  type ReportDialogProps,
  type ReportSubmission,
} from './report-dialog.tsx';

const useClientLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

export const contentActionsLabels = {
  moreActions: 'More actions',
  copyLink: 'Copy link',
  edit: 'Edit',
  delete: 'Delete',
  report: 'Report',
  deleteTitle: 'Delete this content?',
  deleteDescription: 'This action cannot be undone.',
  confirmDelete: 'Delete content',
  cancel: 'Cancel',
  deleteFailure: 'This content could not be deleted.',
} as const;

export type ContentActionsLabels = { readonly [K in keyof typeof contentActionsLabels]: string };

interface ContentIdentity {
  /** The admitted title displayed beside this menu, when there is one. */
  contentTitle?: string | undefined;
  onMenuOpenChange?: ((open: boolean) => void) | undefined;
}

interface ContentActionsCommonProps extends ContentIdentity {
  onCopyLink: () => void | Promise<void>;
  showCopyLink?: boolean;
  labels?: Partial<ContentActionsLabels>;
  triggerRef?: Ref<HTMLButtonElement>;
  closeOnNavigation?: boolean;
  extraEntries?: MenuEntry[];
}

export interface OwnerContentActionsProps extends ContentActionsCommonProps {
  ownsContent: true;
  onEdit: () => void;
  onDelete?: () => void | Promise<void>;
  onReport?: never;
}

export interface OtherContentActionsProps extends ContentActionsCommonProps {
  ownsContent: false;
  onEdit?: never;
  onDelete?: never;
  onReport: (report: ReportSubmission) => Promise<void>;
  showReport?: boolean;
  verified: boolean;
  verification?: ReactNode;
  maxDetails?: number;
  reportReason?: ReportDialogProps['fixedReason'];
  reportRules?: ReportDialogProps['rules'];
  reportLabels?: Partial<ReportDialogLabels>;
  /** Supply `reportOpen` and this callback when the host owns the dialog's open state. */
  reportOpen?: boolean;
  onReportOpenChange?: (open: boolean) => void;
}

export type ContentActionsProps = OwnerContentActionsProps | OtherContentActionsProps;

export function ContentActionTrigger({
  contentTitle,
  'aria-label': label,
  ...props
}: ContentIdentity & Omit<ComponentProps<typeof Button>, 'children' | 'variant'>) {
  return (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      className="ui-touch-target"
      {...props}
      aria-label={label && contentTitle?.trim() ? `${label}: ${contentTitle.trim()}` : label}
      data-slot="content-action-trigger"
    >
      <EllipsisIcon aria-hidden="true" />
    </Button>
  );
}

/** A host with an open command list can present the same admitted actions without a second menu. */
export const ContentActionLayout = createContext<'menu' | 'inline'>('menu');

type FlatEntry = Exclude<MenuEntry, { type: 'radio' | 'submenu' }>;

function InlineContentActions({
  title,
  entries,
  triggerRef,
}: {
  title: string;
  entries: FlatEntry[];
  triggerRef: Ref<HTMLButtonElement> | undefined;
}) {
  // A dialog, copy failure or confirmation returns focus to the command that opened it.
  const [opener, setOpener] = useState<number | null>(null);
  return (
    <div role="group" aria-label={title} data-slot="content-action-list">
      {entries.map((entry, index) => {
        if (entry.type === 'separator') return <hr key={index} className="my-1" />;
        const label = (
          <>
            {entry.icon}
            <span>{entry.label}</span>
          </>
        );
        const row =
          'ui-menu-row flex min-w-0 w-full items-center justify-start gap-2 rounded-md px-2 py-2 text-start text-sm hover:bg-muted';
        return entry.type === 'link' ? (
          <a
            key={index}
            className={row}
            href={entry.disabled ? undefined : entry.href}
            aria-disabled={entry.disabled}
            aria-current={entry.current}
          >
            {label}
          </a>
        ) : (
          <Button
            key={index}
            className={row}
            type="button"
            variant={entry.type === 'destructive' ? 'destructive' : 'ghost'}
            disabled={entry.disabled}
            aria-current={entry.current}
            ref={index === opener ? triggerRef : undefined}
            onFocus={() => setOpener(index)}
            onClick={() => {
              setOpener(index);
              entry.onSelect();
            }}
          >
            {label}
          </Button>
        );
      })}
    </div>
  );
}

export function ContentActionMenu({
  title,
  contentTitle,
  entries,
  triggerRef,
  triggerSize,
  closeOnNavigation = false,
  onMenuOpenChange,
  backLabel,
}: ContentIdentity & {
  title: string;
  entries: MenuEntry[];
  triggerRef?: Ref<HTMLButtonElement>;
  triggerSize?: ComponentProps<typeof Button>['size'];
  closeOnNavigation?: boolean;
  backLabel?: string;
}) {
  const layout = useContext(ContentActionLayout);
  if (
    layout === 'inline' &&
    entries.every((entry): entry is FlatEntry => entry.type !== 'radio' && entry.type !== 'submenu')
  ) {
    return <InlineContentActions title={title} entries={entries} triggerRef={triggerRef} />;
  }
  return (
    <Menu
      title={title}
      sheetIdentity={contentTitle?.trim()}
      entries={entries}
      {...(onMenuOpenChange && { onOpenChange: onMenuOpenChange })}
      closeOnNavigation={closeOnNavigation}
      {...(backLabel ? { backLabel } : {})}
      trigger={
        <ContentActionTrigger
          contentTitle={contentTitle}
          aria-label={title}
          ref={triggerRef}
          {...(triggerSize ? { size: triggerSize } : {})}
        />
      }
    />
  );
}

/**
 * The overflow menu of a piece of content. It composes the shared `Menu`, `alert-dialog` for confirming deletion,
 * and the report dialog. The owner sees editing and deletion actions;
 * everyone else can report the content, so reporting never needs a visible button.
 */
export function ContentActions(props: ContentActionsProps) {
  const [internalReportOpen, setInternalReportOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteFailure, setDeleteFailure] = useState('');
  const labels = { ...contentActionsLabels, ...props.labels };
  const showReport = props.ownsContent === false && props.showReport !== false;
  const reportOpen = showReport && (props.reportOpen ?? internalReportOpen);
  const deleteAvailable = props.ownsContent === true && Boolean(props.onDelete);
  const deleteIncarnation = useRef(0);
  const deleteMounted = useRef(false);
  const deleteOpenRef = useRef(deleteOpen);
  const deleteAvailableRef = useRef(deleteAvailable);
  const deletePendingRef = useRef(false);
  const deleteOperationRef = useRef<object | null>(null);
  const deleteFailureLabelRef = useRef(labels.deleteFailure);
  const opener = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useCallback(
    (button: HTMLButtonElement | null) => {
      opener.current = button;
      if (typeof props.triggerRef === 'function') {
        const cleanup = props.triggerRef(button);
        if (cleanup) {
          return () => {
            opener.current = null;
            cleanup();
          };
        }
      } else if (props.triggerRef) {
        props.triggerRef.current = button;
      }
    },
    [props.triggerRef],
  );

  useClientLayoutEffect(() => {
    deleteFailureLabelRef.current = labels.deleteFailure;
  });

  useClientLayoutEffect(() => {
    deleteMounted.current = true;
    deleteOpenRef.current = deleteOpen;
    deleteAvailableRef.current = deleteAvailable;
    deleteIncarnation.current += 1;
    deleteOperationRef.current = null;
    deletePendingRef.current = false;

    if (!deleteAvailable) {
      setDeleteOpen(false);
      setDeletePending(false);
      setDeleteFailure('');
    }

    return () => {
      deleteMounted.current = false;
      deleteOpenRef.current = false;
      deleteIncarnation.current += 1;
      deleteOperationRef.current = null;
      deletePendingRef.current = false;
    };
  }, [deleteAvailable, deleteOpen]);

  const changeReportOpen = (open: boolean) => {
    if (props.ownsContent !== false || !showReport) return;
    if (props.reportOpen === undefined) setInternalReportOpen(open);
    props.onReportOpenChange?.(open);
  };

  const confirmDelete = async () => {
    if (
      props.ownsContent !== true ||
      !props.onDelete ||
      !deleteMounted.current ||
      !deleteAvailableRef.current ||
      !deleteOpenRef.current ||
      deletePendingRef.current
    )
      return;

    const onDelete = props.onDelete;
    const operation = {};
    const operationIncarnation = deleteIncarnation.current;
    deleteOperationRef.current = operation;
    deletePendingRef.current = true;
    setDeletePending(true);
    setDeleteFailure('');
    const isCurrent = () =>
      deleteMounted.current &&
      deleteAvailableRef.current &&
      deleteOpenRef.current &&
      deleteIncarnation.current === operationIncarnation &&
      deleteOperationRef.current === operation;

    try {
      await onDelete();
      if (!isCurrent()) return;
      setDeleteOpen(false);
    } catch (error) {
      if (!isCurrent()) return;
      const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
      setDeleteFailure(message || deleteFailureLabelRef.current);
    } finally {
      if (isCurrent()) {
        deleteOperationRef.current = null;
        deletePendingRef.current = false;
        setDeletePending(false);
      }
    }
  };

  return (
    <>
      <ContentActionMenu
        title={labels.moreActions}
        onMenuOpenChange={props.onMenuOpenChange}
        contentTitle={props.contentTitle}
        backLabel={labels.cancel}
        triggerRef={triggerRef}
        closeOnNavigation={props.closeOnNavigation ?? false}
        entries={[
          ...(props.showCopyLink === false
            ? []
            : [{ type: 'item' as const, label: labels.copyLink, icon: <LinkIcon />, onSelect: props.onCopyLink }]),
          ...(props.extraEntries ?? []),
          ...(props.extraEntries?.length && (props.ownsContent || showReport) ? [{ type: 'separator' as const }] : []),
          ...(props.ownsContent
            ? [{ type: 'item' as const, label: labels.edit, onSelect: props.onEdit }]
            : showReport
              ? [
                  {
                    type: 'item' as const,
                    label: labels.report,
                    icon: <FlagIcon />,
                    onSelect: () => changeReportOpen(true),
                  },
                ]
              : []),
          ...(props.ownsContent && props.onDelete
            ? [
                { type: 'separator' as const },
                {
                  type: 'destructive' as const,
                  label: labels.delete,
                  onSelect: () => {
                    setDeleteFailure('');
                    setDeleteOpen(true);
                  },
                },
              ]
            : []),
        ]}
      />

      {props.ownsContent ? (
        props.onDelete ? (
          <AlertDialog
            onOpenChange={(open, details) => {
              // A deletion in flight finishes before the dialog may close.
              if (!open && deletePendingRef.current) {
                details.cancel();
                return;
              }
              setDeleteOpen(open);
              if (!open) setDeleteFailure('');
            }}
            open={deleteOpen}
          >
            <AlertDialogContent finalFocus={opener} size="sm">
              <AlertDialogHeader>
                <AlertDialogTitle>{labels.deleteTitle}</AlertDialogTitle>
                <AlertDialogDescription>{labels.deleteDescription}</AlertDialogDescription>
              </AlertDialogHeader>
              {deleteFailure ? (
                <p className="text-destructive text-sm" role="alert">
                  {deleteFailure}
                </p>
              ) : null}
              <AlertDialogFooter>
                <AlertDialogCancel className="ui-control" disabled={deletePending}>
                  {labels.cancel}
                </AlertDialogCancel>
                <AlertDialogAction
                  className="ui-control"
                  aria-busy={deletePending}
                  disabled={deletePending}
                  onClick={confirmDelete}
                  variant="destructive"
                >
                  {deletePending ? <LoaderCircleIcon aria-hidden="true" className="animate-spin" /> : null}
                  {labels.confirmDelete}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null
      ) : showReport ? (
        <ReportDialog
          {...(props.maxDetails === undefined ? {} : { maxDetails: props.maxDetails })}
          {...(props.reportReason === undefined ? {} : { fixedReason: props.reportReason })}
          finalFocus={opener}
          onOpenChange={changeReportOpen}
          rules={props.reportRules}
          onSubmit={props.onReport}
          open={reportOpen}
          verified={props.verified}
          {...(props.verification === undefined ? {} : { verification: props.verification })}
          {...(props.reportLabels === undefined ? {} : { labels: props.reportLabels })}
        />
      ) : null}
    </>
  );
}
