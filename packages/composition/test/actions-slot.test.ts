import { expect, test } from 'bun:test';
import platformProfile from '@rezics/composition/profiles/platform.json' with { type: 'json' };
import { platformRegistry, templateViews, walkStructuralContent, type PresentationProfile } from '../src/index.ts';

const slots = (content: unknown, name: string) =>
  [...walkStructuralContent(platformRegistry, content)].filter(
    (node) => node.type === 'Slot' && node.props.name === name,
  );

test('only subject pages offer actions, once in the subject header', () => {
  const platform = platformProfile as unknown as PresentationProfile;
  for (const entry of [platform.generic, ...platform.bases, ...platform.types]) {
    const { content } = templateViews(entry).overview!;
    const headers = slots(content, 'header');
    expect(headers).toHaveLength(1);
    const children = headers[0]!.props.children;
    const components = [...walkStructuralContent(platformRegistry, children)];
    expect(components.some((node) => node.type === 'SubjectHeader')).toBe(true);
    expect(slots(content, 'actions')).toHaveLength(1);
    expect(slots(children, 'actions')).toHaveLength(1);
  }
  for (const entry of platform.routes) expect(slots(templateViews(entry).overview!.content, 'actions')).toEqual([]);
});
