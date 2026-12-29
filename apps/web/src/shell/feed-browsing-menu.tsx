import { GalleryVertical, PanelsTopLeft } from 'lucide-react';
import { Menu } from '@rezics/ui/menu';
import { useFeedBrowsingChoice } from '../features/feed/browsing-choice';
import { m } from '../paraglide/messages.js';

export function FeedBrowsingMenu() {
  const { mode, choose } = useFeedBrowsingChoice();
  if (!choose) return null;
  const Icon = mode === 'pages' ? PanelsTopLeft : GalleryVertical;
  const label = m.feed_browsing();
  return (
    <Menu
      title={label}
      closeOnNavigation
      trigger={
        <button type="button" className="ui-menu-row">
          <Icon aria-hidden="true" />
          {label}
        </button>
      }
      entries={[
        {
          type: 'radio',
          label,
          value: mode,
          options: [
            { value: 'continuous', label: m.feed_browsing_continuous() },
            { value: 'pages', label: m.feed_browsing_pages() },
          ],
          onValueChange: choose,
        },
      ]}
    />
  );
}
