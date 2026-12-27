import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowLeftRight, ChevronRight, FileDown, FileUp, ListChecks } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { MemoDetail } from './memo';
import { MemoExport } from './memo-export-panel';
import { MemoImport } from './memo-import';
import { memoDate } from './memo-list';
import { memoPortableLimit } from './memo-portable-format';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

type Props = {
  operations: MemoOperations;
  locale: string;
  head: MemoDetail | undefined;
  disabled: boolean;
  onImported: () => void;
};

function TransferAction({
  icon,
  label,
  hint,
  onClick,
  action,
}: {
  action: 'import' | 'single' | 'batch';
  icon: ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      data-transfer={action}
      variant="ghost"
      className="h-auto w-full justify-start gap-3 whitespace-normal px-2 py-4 text-start"
      onClick={onClick}
    >
      {icon}
      <span className="min-w-0 flex-1">
        {label}
        <span className="mt-1 block font-normal text-muted-foreground">{hint}</span>
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground" />
    </Button>
  );
}

/** The workspace keys this whole visit by reader, session, language and admission. */
export function MemoPortability({ operations, locale, head, disabled, onImported }: Props) {
  const [view, setView] = useState<'start' | 'import' | 'single' | 'batch'>();
  const trigger = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const previous = useRef<typeof view>(undefined);
  const protectedImport = useRef(false);
  const [blocked, setBlocked] = useState(false);
  const protect = useCallback((value: boolean) => {
    protectedImport.current = value;
    if (!value) setBlocked(false);
  }, []);
  const canImport = operations.can('create');
  const canExport = operations.can('read');
  const canPick = canExport && operations.can('list');

  useLayoutEffect(() => {
    if (view === 'import') back.current?.focus();
    if (view === 'start' && previous.current) {
      const last = menu.current?.querySelector<HTMLButtonElement>(`[data-transfer="${previous.current}"]`);
      last?.focus();
    }
    previous.current = view;
  }, [view]);

  if (!canImport && !canPick && !(head && canExport)) return null;
  const label =
    canImport && (canPick || (head && canExport))
      ? m.notes_transfer_title()
      : canImport
        ? m.notes_transfer_import()
        : m.notes_transfer_export();
  const open = !!view && operations.current();

  function leave(next?: 'start') {
    if (protectedImport.current) {
      setBlocked(true);
      return;
    }
    setView(next);
  }

  return (
    <>
      <Button
        type="button"
        ref={trigger}
        variant="ghost"
        className={knowledgeControl}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (operations.current()) setView(canImport && !canPick && !(head && canExport) ? 'import' : 'start');
        }}
      >
        <ArrowLeftRight aria-hidden />
        {label}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) leave();
        }}
        title={
          view === 'import'
            ? m.notes_transfer_import()
            : view === 'single' || view === 'batch'
              ? m.notes_transfer_export()
              : label
        }
        description={view === 'start' ? m.notes_transfer_scope() : undefined}
        finalFocus={() => trigger.current ?? false}
        closeLabel={m.editor_workbench_close()}
        className={view === 'start' ? '' : 'sm:max-w-3xl'}
      >
        {open && (
          <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
            {view === 'start' && (
              <div ref={menu} className="divide-y divide-border">
                {head && canExport && (
                  <TransferAction
                    action="single"
                    icon={<FileDown aria-hidden />}
                    label={m.notes_transfer_single()}
                    hint={m.notes_export_saved({ date: memoDate(head.savedAt, locale) })}
                    onClick={() => setView('single')}
                  />
                )}
                {canPick && (
                  <TransferAction
                    action="batch"
                    icon={<ListChecks aria-hidden />}
                    label={m.notes_transfer_choose()}
                    hint={m.notes_export_limit({ limit: memoPortableLimit })}
                    onClick={() => setView('batch')}
                  />
                )}
                {canImport && (
                  <TransferAction
                    action="import"
                    icon={<FileUp aria-hidden />}
                    label={m.notes_transfer_import()}
                    hint={m.notes_transfer_import_hint()}
                    onClick={() => setView('import')}
                  />
                )}
              </div>
            )}
            {view === 'import' && canImport && (
              <>
                {blocked && (
                  <p role="alert" className="text-destructive">
                    {m.notes_transfer_busy()}
                  </p>
                )}
                <MemoImport
                  operations={operations}
                  locale={locale}
                  onImported={onImported}
                  onBusyChange={protect}
                  back={
                    (canPick || (head && canExport)) && (
                      <Button
                        ref={back}
                        type="button"
                        variant="ghost"
                        className={knowledgeControl}
                        onClick={() => leave('start')}
                      >
                        <ArrowLeft aria-hidden />
                        {label}
                      </Button>
                    )
                  }
                />
              </>
            )}
            {((view === 'batch' && canPick) || (view === 'single' && head && canExport)) && (
              <MemoExport
                key={view}
                operations={operations}
                locale={locale}
                head={view === 'single' ? head : undefined}
                reselect={canPick ? () => setView('batch') : undefined}
                back={() => leave('start')}
              />
            )}
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
