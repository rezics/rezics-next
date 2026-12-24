import browser from '../../brand/browser.svg?url';
import launcher from '../../brand/launcher.svg?url';
import reader from '../../brand/reader.svg?url';
import rezics from '../../brand/rezics.svg?url';
import vault from '../../brand/vault.svg?url';

const marks = { rezics, browser, launcher, reader, vault };

/** The surrounding link or product name supplies the accessible label. */
export function RezicsMark({
  product = 'rezics',
  className = 'size-7 shrink-0',
}: {
  product?: keyof typeof marks;
  className?: string;
}) {
  return <img src={marks[product]} width={28} height={28} className={className} alt="" aria-hidden="true" />;
}
