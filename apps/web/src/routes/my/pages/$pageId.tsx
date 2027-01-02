import { createFileRoute } from '@tanstack/react-router';
import { PageDesk } from '../../../blog/admin';
import { requirePageId } from '../../../blog/bridge/routes';
import { BlogPrivate } from '../../../blog/bridge/viewer';

export const Route = createFileRoute('/my/pages/$pageId')({
  beforeLoad: ({ params }) => {
    requirePageId(params.pageId);
  },
  component: ManagePage,
});

function ManagePage() {
  const { pageId } = Route.useParams();
  return <BlogPrivate>{(props) => <PageDesk {...props} pageId={pageId} />}</BlogPrivate>;
}
