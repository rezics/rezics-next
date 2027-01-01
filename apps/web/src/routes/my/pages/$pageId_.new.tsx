import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { requirePageId } from '../../../blog/bridge/routes';
import { BlogPrivate } from '../../../blog/bridge/viewer';
import { BlogEditor } from '../../../blog/editor';

export const Route = createFileRoute('/my/pages/$pageId_/new')({
  beforeLoad: ({ params }) => {
    requirePageId(params.pageId);
  },
  validateSearch: (input: Record<string, unknown>) =>
    v.parse(v.object({ kind: v.fallback(v.optional(v.picklist(['article', 'page'])), undefined) }), input),
  component: NewEntry,
});

function NewEntry() {
  const { pageId } = Route.useParams();
  const { kind } = Route.useSearch();
  return <BlogPrivate>{(props) => <BlogEditor {...props} pageId={pageId} {...(kind ? { kind } : {})} />}</BlogPrivate>;
}
