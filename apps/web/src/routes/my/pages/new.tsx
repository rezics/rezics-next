import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { BlogDesk } from '../../../blog/admin';
import { BlogPrivate } from '../../../blog/bridge/viewer';

export const Route = createFileRoute('/my/pages/new')({
  validateSearch: (input: Record<string, unknown>) =>
    v.parse(v.object({ blog: v.fallback(v.optional(v.literal('1')), undefined) }), input),
  component: NewPage,
});

function NewPage() {
  const { blog } = Route.useSearch();
  return <BlogPrivate>{(props) => <BlogDesk {...props} create={blog ? 'blog' : 'page'} />}</BlogPrivate>;
}
