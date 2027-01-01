import { createFileRoute } from '@tanstack/react-router';
import { BlogDesk } from '../../../blog/admin';
import { BlogPrivate } from '../../../blog/bridge/viewer';

export const Route = createFileRoute('/my/pages/')({
  component: Pages,
});

function Pages() {
  return <BlogPrivate>{(props) => <BlogDesk {...props} />}</BlogPrivate>;
}
