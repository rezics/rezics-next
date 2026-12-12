import { Button } from '@rezics/ui/shadcn/button';
import { Cover, type CoverSummary } from '@rezics/ui/cover';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useId, useState, type Ref } from 'react';
import { coverSrc } from '../../media/cover-src';
import { contentsBranchKeyDown } from './chapter-contents-list';
import { HostedSubjectContents } from './subject-contents';

export function VolumeContents({
  subjectId,
  title,
  lang,
  type,
  cover,
  suitability,
  href,
  focusId,
  buttonRef,
  newTab,
  locale,
  workReturn,
}: {
  subjectId: string;
  title: string;
  lang?: string | undefined;
  type: string;
  cover?: CoverSummary | undefined;
  suitability: 'blur' | 'show';
  href: string;
  focusId?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  newTab?: boolean;
  locale: string;
  workReturn: string;
}) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((current) => !current);
  // A withheld thumbnail would add a reveal button inside the navigation link.
  const image = cover?.withheld && suitability !== 'show' ? null : (cover ?? null);
  return (
    <div data-slot="volume-contents" className="min-w-0">
      <div className="flex min-w-0 items-stretch gap-3">
        <Button
          variant="ghost"
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          className="ui-control h-auto min-h-11 min-w-0 flex-1 justify-start gap-2 rounded-md px-2 py-2 text-start text-base font-medium whitespace-normal"
          onClick={toggle}
          onKeyDown={(event) => contentsBranchKeyDown(event, open, toggle)}
        >
          {open ? (
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
          )}
          <bdi lang={lang} className="min-w-0 wrap-anywhere">
            {title}
          </bdi>
        </Button>
        <a
          id={focusId}
          href={href}
          data-slot="volume-cover"
          aria-label={title}
          lang={lang}
          target={newTab ? '_blank' : undefined}
          rel={newTab ? 'noopener noreferrer' : undefined}
          className="shrink-0 self-center rounded-lg hover:ring-2 hover:ring-foreground/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Cover
            subject={{ id: subjectId, title, types: [type] }}
            cover={image}
            suitability={suitability}
            size="xs"
            decorative
            src={coverSrc}
          />
        </a>
      </div>
      <div id={panel} hidden={!open} className="ms-3 mt-1 min-w-0 border-s ps-2">
        {open && <HostedSubjectContents subjectId={subjectId} locale={locale} workReturn={workReturn} />}
      </div>
    </div>
  );
}
