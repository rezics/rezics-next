import { ChevronDown } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { HostedSubjectContents } from './subject-contents';

export function VolumeContents({
  subjectId,
  locale,
  open,
  onOpenChange,
  workReturn,
}: {
  subjectId: string;
  locale: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workReturn?: string | undefined;
}) {
  return (
    <details
      open={open}
      onToggle={(event) => {
        if (event.currentTarget.open !== open) onOpenChange(event.currentTarget.open);
      }}
      className="group/volume min-w-0"
    >
      <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground marker:content-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
        {m.book_contents_volume_chapters({}, { locale: locale as never })}
        <ChevronDown aria-hidden="true" className="size-3.5 group-open/volume:rotate-180" />
      </summary>
      {open && (
        <div className="border-s border-border pt-3 ps-3 sm:ps-5">
          <HostedSubjectContents subjectId={subjectId} locale={locale} workReturn={workReturn} />
        </div>
      )}
    </details>
  );
}
