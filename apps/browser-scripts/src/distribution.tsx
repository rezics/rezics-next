import { useEffect, useState } from 'react';
import { ArrowUpRight, Copy } from 'lucide-react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { fileDigest, type Release } from './release';
import { useManagerServices } from './services';

export function Distribution({ release }: { release: Release }) {
  const { copy } = useManagerServices();
  const [digest, setDigest] = useState('');
  const [message, setMessage] = useState('');
  const bytes = new TextEncoder().encode(release.source);
  useEffect(() => {
    void fileDigest(bytes).then(setDigest, () => setMessage('File digest unavailable.'));
  }, [release]);
  const facts = [
    release.name,
    release.description,
    release.author,
    release.license,
    release.packageId,
    'Version ' + release.version,
    bytes.length + ' bytes',
    'SHA-256 ' + digest,
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <NativeDisclosure label="Share through the REZICS Catalogue">
      <div className="source">
        <p>
          Download the .user.js file and share it at a location you control. Search for its Package first. Create a
          Package if needed, then link a Package Release with its version and file location.
        </p>
        <pre tabIndex={0}>{facts}</pre>
        <p>Search sends the name to REZICS. You decide what to add on the site. The source stays here.</p>
        <div className="tools">
          <Button
            size="sm"
            className="ui-control-sm"
            variant="outline"
            disabled={!digest}
            onClick={() => {
              void copy(facts).then(
                () => setMessage('Release details copied.'),
                () => setMessage('Select and copy the details above.'),
              );
            }}
          >
            <Copy />
            Copy details
          </Button>
          <a
            className="link ui-touch-target"
            target="_blank"
            rel="noreferrer"
            href={'https://rezics.com/en/search?type=rezics%3APackage&q=' + encodeURIComponent(release.name)}
          >
            Find package <ArrowUpRight size={15} />
          </a>
          <a
            className="link ui-touch-target"
            target="_blank"
            rel="noreferrer"
            href="https://rezics.com/en/catalogue/new"
          >
            Create in Catalogue <ArrowUpRight size={15} />
          </a>
        </div>
        {message && <p role="status">{message}</p>}
      </div>
    </NativeDisclosure>
  );
}
