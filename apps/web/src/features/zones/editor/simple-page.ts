import type { CompositionDocument } from '@rezics/composition';
import type { ZoneConfigureInput } from '../../../zones/appearance';

/** An empty page, an optional heading and a single plain paragraph can be edited without the block editor. */
export function simplePageFields(document: CompositionDocument) {
  const { content } = document;
  const heading = content[0]?.type === 'Heading' && content[0].props.level === 1 ? content[0] : undefined;
  const body = content[heading ? 1 : 0];
  if (
    (heading && typeof heading.props.text !== 'string') ||
    (body && (body.type !== 'Text' || typeof body.props.text !== 'string')) ||
    content.length > (heading ? 2 : 1)
  )
    return null;

  return { heading, body };
}

export function isSimpleSite({ configuration, mounts }: ZoneConfigureInput) {
  return (
    !mounts.length &&
    !configuration.scope.length &&
    configuration.pages.length > 0 &&
    configuration.pages.every(({ document }) => !!simplePageFields(document))
  );
}
