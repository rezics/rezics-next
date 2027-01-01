import { createFileRoute } from '@tanstack/react-router';
import { requirePageId } from '../../../blog/bridge/routes';
import { BlogPrivate } from '../../../blog/bridge/viewer';
import { BlogEditor } from '../../../blog/editor';

export const Route = createFileRoute('/my/pages/$pageId_/edit/$articleId')({
  beforeLoad: ({ params }) => {
    requirePageId(params.pageId);
    requirePageId(params.articleId);
  },
  component: EditEntry,
});

function EditEntry() {
  const { pageId, articleId } = Route.useParams();
  return <BlogPrivate>{(props) => <BlogEditor {...props} pageId={pageId} articleId={articleId} />}</BlogPrivate>;
}
