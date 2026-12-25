import { useContext } from 'react';
import { GalleryVertical, PanelsTopLeft } from 'lucide-react';
import { Menu } from '@rezics/ui/menu';
import { FeedBrowsingMode, setFeedBrowsing, useFeedBrowsing } from '../features/feed/browsing';
import { m } from '../paraglide/messages.js';

export function FeedBrowsingMenu() {
  const mode = useFeedBrowsing();
  const fixed = useContext(FeedBrowsingMode);
  if (fixed) return null;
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
          onValueChange: (value) => {
            if (value === 'pages' || value === 'continuous') setFeedBrowsing(value);
          },
        },
      ]}
    />
  );
}
