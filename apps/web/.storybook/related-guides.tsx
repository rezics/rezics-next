// The manager bundles addons with the classic JSX runtime.
import React from 'react';
import { BookOpen } from 'lucide-react';
import { ActionList, Button, PopoverProvider } from 'storybook/internal/components';
import { addons, types, useStorybookState } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';
import { managerId } from '../../../scripts/development-sites';
import type { relatedGuides } from '../../../scripts/journeys/read';

const guides: ReturnType<typeof relatedGuides> = JSON.parse(
  document.getElementById('related-guides')?.textContent ?? '{}',
);

const GuidesButton = styled(Button)({
  '@media (max-width: 599px)': {
    width: 28,
    paddingInline: 0,
    '.label': { display: 'none' },
  },
});

function RelatedGuides() {
  const { storyId, refId, viewMode } = useStorybookState();
  if (viewMode !== 'story' || !storyId) return null;
  const id = managerId(refId || 'web', storyId);
  const links = guides[id];
  if (!links) return null;
  return (
    <PopoverProvider
      key={id}
      ariaLabel="Related guides in the Handbook"
      placement="bottom"
      popover={({ onHide }) => (
        <ActionList style={{ maxWidth: 'min(20rem, 85vw)' }}>
          {links.map(({ title, url }) => (
            <ActionList.Item key={url}>
              <ActionList.Link
                ariaLabel={false}
                href={url}
                target="_blank"
                rel="noreferrer"
                onClick={onHide}
                style={{ minHeight: 44 }}
              >
                <ActionList.Text style={{ whiteSpace: 'normal' }}>{title}</ActionList.Text>
                <span aria-hidden="true">↗</span>
              </ActionList.Link>
            </ActionList.Item>
          ))}
        </ActionList>
      )}
    >
      <GuidesButton
        ariaLabel="Related guides"
        tooltip="Read related guides in the Handbook"
        variant="ghost"
        size="small"
      >
        <BookOpen size={16} aria-hidden="true" />
        <span className="label">Guides</span>
      </GuidesButton>
    </PopoverProvider>
  );
}

addons.register('rezics/guides', () => {
  addons.add('rezics/guides/tool', {
    type: types.TOOL,
    title: 'Related guides',
    render: () => <RelatedGuides />,
  });
});
