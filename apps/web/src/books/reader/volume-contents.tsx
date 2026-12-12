import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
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
      <NativeDisclosureSummary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9">
        {m.book_contents_volume_chapters({}, { locale: locale as never })}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/volume:rotate-180" />
      </NativeDisclosureSummary>
      {open && <HostedSubjectContents subjectId={subjectId} locale={locale} workReturn={workReturn} />}
    </details>
  );
}
