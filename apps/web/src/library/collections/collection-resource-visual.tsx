import { nativeTargetFamily, type ResourceSummary } from '@rezics/operations/resource';
import { Folder, Globe, MapPin, MessageCircle, MessagesSquare, Notebook } from 'lucide-react';

const icons = {
  collection: Folder,
  realm: Globe,
  zone: MapPin,
  post: MessageCircle,
  thread: MessagesSquare,
  conversation: MessagesSquare,
  subject: Notebook,
};

/** Give non-catalogue items a place in the cover column without borrowing artwork. */
export function ResourceVisual({ resource }: { resource: ResourceSummary }) {
  const Icon = icons[nativeTargetFamily(resource)];
  return (
    <div
      aria-hidden="true"
      className="grid aspect-square max-h-24 w-full place-items-center rounded-lg bg-muted text-muted-foreground"
    >
      <Icon className="size-6" />
    </div>
  );
}
