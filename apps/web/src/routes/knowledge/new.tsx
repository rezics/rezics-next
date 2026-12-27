import { ArrowLeft } from 'lucide-react';
import { citationSource } from '../../knowledge/reference-paste';
import { chapterSource } from '../../knowledge/chapter-source';
import { knowledgeLink } from '../../knowledge/workspace';
import { createFileRoute, Link, notFound } from '@tanstack/react-router';
import { useState } from 'react';
import { useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import { getLocale } from '../../paraglide/runtime.js';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { KnowledgePrivatePage } from '../../knowledge/private-page';
import {
  isKnowledgeId,
  parseKnowledgeChildNoteAddress,
  parseKnowledgePrivateSubjectSearch,
  type KnowledgeChildNoteAddress,
} from '../../knowledge/private-knowledge';
import { ProgressPicker, type ProgressPickerSubject } from '../../library/activity/progress/progress-picker';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { PageHeading } from '../../shell/page-heading';

export const Route = createFileRoute('/knowledge/new')({
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  validateSearch(
    search: Record<string, unknown>,
  ):
    | { subjectId?: string; chapter?: string; citation?: string }
    | { rootNotebookId: string }
    | KnowledgeChildNoteAddress {
    if (search.citation !== undefined) {
      const citation = citationSource(search.citation, search.subjectId);
      if (!citation || !isKnowledgeId(search.subjectId) || Object.keys(search).length !== 2) throw notFound();
      return { subjectId: search.subjectId, citation };
    }
    if (search.rootNotebookId !== undefined) {
      if (!isKnowledgeId(search.rootNotebookId) || Object.keys(search).length !== 1) throw notFound();
      return { rootNotebookId: search.rootNotebookId };
    }
    if (
      ['notebookId', 'parentDocumentId', 'parentPlacementId', 'structureRevisionId'].some(
        (key) => search[key] !== undefined,
      )
    ) {
      const child = parseKnowledgeChildNoteAddress(search);
      if (!child || search.subjectId !== undefined || search.chapter !== undefined) throw notFound();
      return child;
    }
    const chapter = chapterSource(search.chapter);
    if (search.chapter !== undefined && !chapter) throw notFound();
    return {
      ...(chapter ? { chapter } : {}),
      ...(search.subjectId === undefined
        ? {}
        : { subjectId: typeof search.subjectId === 'string' ? search.subjectId : '' }),
    };
  },
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => {
    if ('rootNotebookId' in deps) return { kind: 'create' as const, rootNotebookId: deps.rootNotebookId };
    if ('notebookId' in deps) return { kind: 'create' as const, child: deps };
    const source = deps.chapter ? { chapter: deps.chapter } : {};
    if (deps.subjectId === undefined) return { kind: 'choose' as const, ...source };
    const parsed = parseKnowledgePrivateSubjectSearch(deps);
    if (!parsed) throw notFound();
    return { kind: 'create' as const, ...parsed, ...source, ...(deps.citation ? { citation: deps.citation } : {}) };
  },
  head: ({ match }) =>
    pageHead(
      { title: m.knowledge_private_create_kind(), robots: 'noindex, nofollow' },
      pageHeadContext(match.pathname),
    ),
  component: KnowledgePrivateNewRoute,
});

function KnowledgePrivateNewRoute() {
  const address = Route.useLoaderData();
  return address.kind === 'choose' ? (
    <ChooseSubject key={address.chapter} chapter={address.chapter} />
  ) : (
    <KnowledgePrivatePage address={address} />
  );
}

function ChooseSubject({ chapter }: { chapter: string | undefined }) {
  const navigate = Route.useNavigate();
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
        <Link to="/knowledge" preload={false} className={`${knowledgeLink} min-h-10 gap-2 text-sm`}>
          <ArrowLeft aria-hidden className="size-4 shrink-0" />
          {m.knowledge_navigation_heading()}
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
