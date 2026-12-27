import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { BookCopy } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { HostedSubjectContents } from './subject-contents';

export function OtherPublications({
  subjectId,
  catalogueId,
  title,
  locale,
  workReturn,
}: {
  subjectId: string;
  catalogueId: string;
  title: string;
  locale: Locale;
  workReturn: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const label = m.book_reader_try_edition({}, { locale });
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="ghost"
        className="ui-control text-start"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <BookCopy aria-hidden />
        {label}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={label}
        description={
          <>
            <bdi className="font-medium text-foreground wrap-anywhere">{title}</bdi>
            <br />
            {m.book_reader_try_help({}, { locale })}
          </>
        }
        closeLabel={m.action_cancel({}, { locale })}
        finalFocus={() => trigger.current ?? false}
      >
        {open && (
          <HostedSubjectContents
            subjectId={subjectId}
            locale={locale}
            workReturn={workReturn}
            otherThan={catalogueId}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}
