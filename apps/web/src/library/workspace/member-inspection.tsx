import { useCallback, useId, useLayoutEffect, useRef } from 'react';
import { Cover } from '@rezics/ui/cover';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ExternalLinkIcon, ListIcon } from 'lucide-react';
import { coverSrc } from '../../media/cover-src';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { CollectionMemberNote, CollectionMemberSummary } from '../collections/reader/collection-member-details';
import { memberHref } from '../collections/collection-resource';
import { ResourceVisual } from '../collections/collection-resource-visual';
import { coverSubject } from '../subject-row';
import { InspectionControls, useLibraryPanes } from './panes';
import type { RailMembersModel, RailSelection } from './rail-model';

export function MemberInspection({
  model,
  visit,
  listHref,
  source,
  choose,
  close,
}: {
  model: RailMembersModel;
  visit: { selection: RailSelection };
  source: string;
  listHref: string;
  choose: (selection: RailSelection) => void;
  close: () => void;
}) {
  const { selection } = visit;
  const heading = useRef<HTMLHeadingElement>(null);
  const attach = useLibraryPanes()?.attachSummary;
  const subjectId = selection.member.subject?.id;
  const summary = useCallback(
    (element: HTMLDivElement | null) => {
      attach?.(element && subjectId ? { element, subjectId } : null);
    },
    [attach, subjectId],
  );
  const headingId = useId();
  // Reopening the same occurrence from the chooser is a new request for heading focus.
  useLayoutEffect(() => {
    if (model.current()) heading.current?.focus();
  }, [model, visit]);
  const { member, title } = selection;
  const target = memberHref(member, getLocale());
  const { subject, resource } = member;
  const index = model.selections.indexOf(selection);
  if (index < 0 || !model.current()) return null;
  return (
    <section
      data-library-member-detail
      aria-labelledby={headingId}
      className="min-w-0 space-y-5"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <InspectionControls
        label={source}
        index={index}
        count={model.selections.length}
        choose={(i) => {
          const next = model.selections[i];
          if (next && model.current()) choose(next);
        }}
        close={close}
      />
      <div className="flex min-w-0 items-start gap-4 md:gap-7">
        {subject ? (
          <div className="w-1/3 max-w-48 shrink-0">
            <Cover
              subject={coverSubject(subject)}
              cover={subject.cover}
              src={coverSrc}
              decorative
              size="fill"
              labels={{
                withheld: m.thread_cover_withheld(),
                reveal: m.thread_cover_reveal(),
                credit: m.thread_cover_credit(),
                via: m.thread_cover_via(),
              }}
            />
          </div>
        ) : resource ? (
          <div className="w-20 shrink-0">
            <ResourceVisual resource={resource} />
          </div>
        ) : null}
        <div className="min-w-0 flex-1 space-y-3">
          <span className="text-xs text-muted-foreground wrap-anywhere">
            {source} · {m.library_collection_position_on_page({ position: selection.position })}
          </span>
          <h2
            id={headingId}
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-44 text-xl font-semibold tracking-tight wrap-anywhere outline-none md:text-3xl"
            dir="auto"
            lang={subject?.labelLanguage}
          >
            {title}
          </h2>
          <CollectionMemberSummary member={member} showNote={false} />
          {subjectId ? <div key={subjectId} className="min-w-0 empty:hidden" ref={summary} /> : null}
          <div className="flex min-w-0 flex-wrap gap-2">
            {target ? (
              <a
                href={target}
                className={buttonVariants({
                  className: 'ui-control h-auto max-w-full whitespace-normal wrap-anywhere',
                })}
              >
                <ExternalLinkIcon aria-hidden />
                {subject ? m.library_entry_reading_open_work() : m.library_subject_collection_open({ title })}
              </a>
            ) : null}
            <a
              href={listHref}
              className={buttonVariants({
                variant: 'outline',
                className: 'ui-control h-auto max-w-full whitespace-normal wrap-anywhere',
              })}
            >
              <ListIcon aria-hidden />
              {m.library_workspace_see_all()}
            </a>
          </div>
        </div>
      </div>
      {member.note?.trim() ? <CollectionMemberNote note={member.note} heading="h3" /> : null}
    </section>
  );
}
