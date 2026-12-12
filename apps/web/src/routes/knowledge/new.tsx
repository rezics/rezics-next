import { ArrowLeft } from 'lucide-react';
import { knowledgeLink } from '../../knowledge/workspace';
import { createFileRoute, Link, notFound } from '@tanstack/react-router';
import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { KnowledgePrivatePage } from '../../knowledge/private-page';
import {
  parseKnowledgeChildNoteAddress,
  parseKnowledgePrivateSubjectSearch,
  type KnowledgeChildNoteAddress,
} from '../../knowledge/private-knowledge';
import { ProgressPicker, type ProgressPickerSubject } from '../../library/progress-picker';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { PageHeading } from '../../shell/page-heading';

export const Route = createFileRoute('/knowledge/new')({
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  validateSearch(search: Record<string, unknown>): { subjectId?: string } | KnowledgeChildNoteAddress {
    if (
      ['notebookId', 'parentDocumentId', 'parentPlacementId', 'structureRevisionId'].some(
        (key) => search[key] !== undefined,
      )
    ) {
      const child = parseKnowledgeChildNoteAddress(search);
      if (!child || search.subjectId !== undefined) throw notFound();
      return child;
    }
    if (search.subjectId === undefined) return {};
    return { subjectId: typeof search.subjectId === 'string' ? search.subjectId : '' };
  },
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => {
    if ('notebookId' in deps) return { kind: 'create' as const, child: deps };
    if (deps.subjectId === undefined) return null;
    const parsed = parseKnowledgePrivateSubjectSearch(deps);
    if (!parsed) throw notFound();
    return { kind: 'create' as const, ...parsed };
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
  return address ? <KnowledgePrivatePage address={address} /> : <ChooseSubject />;
}

function ChooseSubject() {
  const navigate = Route.useNavigate();
  const [selected, setSelected] = useState<ProgressPickerSubject[]>([]);
  return (
    <section className="mx-auto w-full max-w-3xl space-y-6">
      <header className="space-y-2 border-b border-border pb-5">
        <Link to="/knowledge" preload={false} className={`${knowledgeLink} min-h-10 gap-2 text-sm`}>
          <ArrowLeft aria-hidden className="size-4 shrink-0" />
          {m.knowledge_navigation_heading()}
        </Link>
        <PageHeading>{m.knowledge_private_create_kind()}</PageHeading>
      </header>
      <form
        className="grid max-w-xl gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const subjectId = selected[0]?.id;
          if (subjectId) void navigate({ search: { subjectId } });
        }}
      >
        <h2 className="text-base font-semibold">{m.knowledge_private_subject()}</h2>
        <ProgressPicker label={m.search_label()} value={selected} onValueChange={setSelected} />
        <Button type="submit" className="ui-control justify-self-start" disabled={!selected.length}>
          {m.knowledge_private_choose_notebook()}
        </Button>
      </form>
    </section>
  );
}
