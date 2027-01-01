import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { ListRowControl } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Cover, type CoverSummary } from '@rezics/ui/cover';
import { ChevronDown } from 'lucide-react';
import { useId, useState, type Ref } from 'react';
import { m } from '../../paraglide/messages.js';
import { coverSrc } from '../../media/cover-src';
import { contentsBranchKeyDown } from './chapter-contents-list';
import { CatalogueContents } from './catalogue-contents';
import { HostedSubjectContents } from './subject-contents';

export function VolumeContents({
  subjectId,
  title,
  position,
  lang,
  type,
  cover,
  suitability,
  href,
  focusId,
  buttonRef,
  locale,
  workReturn,
  context,
  realm,
  spoiler,
}: {
  subjectId: string;
  title: string;
  position?: string | undefined;
  lang?: string | undefined;
  type: string;
  cover?: CoverSummary | undefined;
  suitability: 'blur' | 'show';
  href: string;
  focusId?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  locale: string;
  workReturn: string;
  context?: string | undefined;
  realm?: string | undefined;
  spoiler: 0 | 1 | 2;
}) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((current) => !current);
  const chapters = m.book_contents_chapters({}, { locale: locale as never });
  const holderContext = context ?? (realm ? undefined : PAGE_GLOBAL_CONTEXT);
  const online = <HostedSubjectContents subjectId={subjectId} locale={locale} workReturn={workReturn} />;
  return (
    <div data-slot="volume-contents" className="min-w-0">
      <ContentItemFrame as="div" className="flex min-w-0 items-center gap-3 sm:gap-4">
        <Cover
          subject={{ id: subjectId, title, types: [type] }}
          cover={cover ?? null}
          suitability={suitability}
          size="xs"
          decorative
          src={coverSrc}
          className={cover?.withheld && suitability !== 'show' ? 'relative z-10' : ''}
        />
        <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
          <ContentItemHeading level={3} className="text-base leading-snug font-semibold">
            <a
              id={focusId}
              href={href}
              data-slot="volume-cover"
              lang={lang}
              className="list-row-overlay scroll-my-28 after:absolute after:inset-0 after:z-[1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <bdi>{title}</bdi>
            </a>
          </ContentItemHeading>
          <ListRowControl className="flex w-full items-center gap-2">
            {position && (
              <span id={panel + '-position'} className="me-auto min-w-0 text-sm text-muted-foreground tabular-nums">
                {position}
              </span>
            )}
            <Button
              variant="ghost"
              ref={buttonRef}
              type="button"
              aria-expanded={open}
              aria-label={chapters + ' · ' + title}
              aria-controls={panel}
              aria-describedby={position ? panel + '-position' : undefined}
              className="ui-control-sm static justify-start gap-2 px-0 text-start whitespace-normal after:absolute after:inset-0"
              onClick={toggle}
              onKeyDown={(event) => contentsBranchKeyDown(event, open, toggle)}
            >
              {chapters}
              <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : undefined} />
            </Button>
          </ListRowControl>
        </div>
      </ContentItemFrame>
      <div id={panel} hidden={!open} className="mt-2 min-w-0 sm:ms-16">
        {open &&
          (holderContext &&
          (type === 'schema:Book' || type === 'schema:PublicationVolume' || type === 'bf:Instance') ? (
            <CatalogueContents
              online={online}
              scope={{ id: subjectId, context: holderContext, realm, locale, spoiler }}
              label={title}
            />
          ) : (
            online
          ))}
      </div>
    </div>
  );
}
