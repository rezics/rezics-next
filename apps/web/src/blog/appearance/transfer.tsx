import { useRef } from 'react';
import { Download, Upload } from 'lucide-react';
import { parseBlogTheme, type BlogThemeSettings } from '@rezics/blog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';

export function Transfer({
  theme,
  open,
  loading,
  error,
}: {
  theme: BlogThemeSettings | null;
  open: (value: BlogThemeSettings) => void;
  loading: (busy: boolean) => void;
  error: (message: string) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  async function read(source: File) {
    loading(true);
    try {
      if (source.size > 256 * 1024) throw new RangeError();
      open(parseBlogTheme(JSON.parse(await source.text())));
    } catch {
      error(m.blog_appearance_invalid_file());
    } finally {
      loading(false);
    }
  }
  function download() {
    if (!theme) return;
    const name = theme.name?.replace(/[^\p{L}\p{N}._-]+/gu, '-');
    try {
      downloadLocalBlob(
        new Blob([JSON.stringify(theme, null, 2) + '\n'], { type: 'application/json' }),
        'blog-' + (name || theme.theme) + '.json',
      );
      error('');
    } catch {
      error(m.blog_appearance_failed_export());
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      <input
        ref={file}
        hidden
        type="file"
        accept=".json,application/json"
        onChange={(event) => {
          const source = event.target.files?.[0];
          event.target.value = '';
          if (source) void read(source);
        }}
      />
      <Button type="button" variant="outline" onClick={() => file.current?.click()}>
        <Upload aria-hidden />
        {m.blog_appearance_import()}
      </Button>
      <Button type="button" variant="outline" disabled={!theme} onClick={download}>
        <Download aria-hidden />
        {m.blog_appearance_export()}
      </Button>
    </div>
  );
}
