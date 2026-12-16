import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { withSurface } from '../stories/support.tsx';
import { SortOption, SortSelector } from './sort-selector.tsx';

function CommentSort() {
  const [current, setCurrent] = useState('Best');
  return (
    <SortSelector label="Sort comments by" current={current}>
      {['Best', 'New', 'Oldest'].map((label) => (
        <SortOption key={label} selected={current === label} onSelect={() => setCurrent(label)}>
          {label}
        </SortOption>
      ))}
    </SortSelector>
  );
}

const meta = {
  title: 'Data Display/Sort Selector',
  component: CommentSort,
  decorators: [withSurface],
} satisfies Meta<typeof CommentSort>;
export default meta;

export const Comments: StoryObj<typeof meta> = {};
