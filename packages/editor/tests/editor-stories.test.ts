import { test } from 'bun:test';
import { join } from 'node:path';
import { checkStories } from '../../ui/scripts/check-stories.ts';

const root = join(import.meta.dir, '..');
const stories = [
  'src/components/document-body.stories.tsx',
  'src/components/document-spoiler.stories.tsx',
  'src/components/document-mixed-script.stories.tsx',
  'src/components/prose.stories.tsx',
  'src/components/rich-text-editor.stories.tsx',
  'src/components/editor-block-source.stories.tsx',
  'src/components/editor-domain.stories.tsx',
  'src/components/editor-image.stories.tsx',
  'src/components/editor-link.stories.tsx',
  'src/components/editor-mention.stories.tsx',
  'src/components/editor-mixed-script.stories.tsx',
  'src/components/editor-preferences.stories.tsx',
  'src/components/editor-selection-menu.stories.tsx',
  'src/components/editor-slash-menu.stories.tsx',
  'src/components/editor-structural.stories.tsx',
  'src/components/editor-touch-bar.stories.tsx',
  'src/stories/writing/editor-interactions.stories.tsx',
];

test('reader and editor interactions pass in the browser', () => checkStories(root, stories), 900_000);
