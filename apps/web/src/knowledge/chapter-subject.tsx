import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { ProgressPicker, type ProgressPickerSubject } from '../library/activity/progress/progress-picker';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { websiteSignInHref } from '../session/return-target';
import { PageHeading } from '../shell/page-heading';
import { knowledgeLink } from './workspace';

export function KnowledgeChapterSubject({ chapter }: { chapter: string | undefined }) {
  const navigate = useNavigate({ from: '/knowledge/new' });
  const session = useSession();
  const [selected, setSelected] = useState<ProgressPickerSubject[]>([]);
  const subjectId = selected[0]?.id;
  const search = subjectId ? { subjectId, ...(chapter ? { chapter } : {}) } : null;
  const guestHref =
    session.state === 'signed-out' && search
      ? websiteSignInHref(`/${getLocale()}/knowledge/new?${new URLSearchParams(search)}`)
      : null;
  return (
    <section className="mx-auto w-full max-w-3xl space-y-6">
      <header className="space-y-2 border-b border-border pb-5">
        <Link
          to="/knowledge"
          search={{ view: 'notebooks' }}
          preload={false}
          className={`${knowledgeLink} min-h-10 gap-2 text-sm`}
        >
          <ArrowLeft aria-hidden className="size-4 shrink-0" />
          {m.rw_knowledge_notebooks()}
        </Link>
        {chapter && (
          <a href={chapter} className={knowledgeLink} rel="noreferrer" target="_blank">
            {m.book_reader_return_chapter()}
          </a>
        )}
        <PageHeading>{m.knowledge_private_create_kind()}</PageHeading>
      </header>
      <form
        className="grid max-w-xl gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (guestHref) window.location.assign(guestHref);
          else if (search) void navigate({ search });
        }}
      >
        <h2 className="text-base font-semibold">{m.knowledge_private_subject()}</h2>
        <ProgressPicker label={m.search_label()} value={selected} onValueChange={setSelected} />
        {guestHref ? (
          <a href={guestHref} className={buttonVariants({ className: 'ui-control justify-self-start' })}>
            {m.knowledge_private_choose_notebook()}
          </a>
        ) : (
          <Button type="submit" className="ui-control justify-self-start" disabled={!selected.length}>
            {m.knowledge_private_choose_notebook()}
          </Button>
        )}
      </form>
    </section>
  );
}
