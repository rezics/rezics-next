import type { ReceivedZonePage } from './receive';

export function guidePage(page: ReceivedZonePage) {
  return (
    !Object.keys(page.reads).length &&
    page.document.content.every(
      ({ type, props }) =>
        type === 'Heading' ||
        type === 'Text' ||
        (type === 'Section' && Array.isArray(props.children) && !props.children.length),
    )
  );
}
