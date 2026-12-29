import { ShortIdentifier, type ShortIdentifierProps } from '@rezics/ui/short-identifier';

const labels = { copy: 'Copy reference', copied: 'Copied', failed: 'Copy this reference manually' };

/** Always copies the full local or remote identity, including when the displayed reference is shortened. */
export function Identifier(props: Omit<ShortIdentifierProps, 'labels'>) {
  return <ShortIdentifier {...props} labels={labels} />;
}
