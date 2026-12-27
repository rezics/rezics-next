import { useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { browserPublicOrigin } from '../../shell/origin';
import { accountHref } from '../../subject/subject-href';
import { isCanonicalPublicHandle } from './handle';

export function ShareProfile({ handle, locale }: { handle: string; locale: string }) {
  const [result, setResult] = useState<'copied' | 'idle' | { url: string }>('idle');
  if (!isCanonicalPublicHandle(handle)) return null;
  const copy = async () => {
    const url = browserPublicOrigin() + accountHref(locale, handle);
    try {
      await navigator.clipboard.writeText(url);
      setResult('copied');
    } catch {
      setResult({ url });
    }
  };
  return (
    <div className="grid min-w-0 gap-1">
      <Button type="button" variant="outline" className="ui-control justify-self-start" onClick={() => void copy()}>
        {result === 'copied' ? <Check aria-hidden /> : <Link2 aria-hidden />}
        <span aria-live="polite">{result === 'copied' ? m.board_feed_link_copied() : m.profile_showcase_copy()}</span>
      </Button>
      {typeof result === 'object' && (
        <label className="grid min-w-0 gap-1 text-sm">
          <span role="status">{m.following_reading_copy_failed()}</span>
          <Input readOnly value={result.url} onFocus={(event) => event.currentTarget.select()} />
        </label>
      )}
    </div>
  );
}
