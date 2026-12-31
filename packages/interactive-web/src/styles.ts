import { tokenizer, TokenType, type CSSToken } from '@csstools/css-tokenizer';
import { locations, unsupported, type Assets, type Location } from './assets.ts';
import { InteractiveWebError } from './contract.ts';

// CSS tokens distinguish a URL from the same characters in a comment or quoted string.
// Only an unqualified local @import is flattened. Nested imports resolve at their own file.
export function styles(assets: Assets, css: string, origin: Location, chain: string[] = []): string {
  if (chain.length >= 16 || chain.includes(origin.path))
    unsupported(origin, 'Resolve circular or deeply nested CSS imports.');
  const at = locations(css, origin);
  const reader = tokenizer(
    { css },
    {
      onParseError(error) {
        const point = at(error.sourceStart);
        throw new InteractiveWebError('invalid_source', point.path, 'Malformed CSS token.', point.line, point.column);
      },
    },
  );
  function significant(): CSSToken {
    let token = reader.nextToken();
    while (token[0] === TokenType.Whitespace || token[0] === TokenType.Comment) token = reader.nextToken();
    return token;
  }
  function url(token: CSSToken) {
    if (token[0] === TokenType.URL) return { value: token[4].value, end: token[3] + 1 };
    if (token[0] === TokenType.Function && token[4].value.toLowerCase() === 'url') {
      const value = significant();
      const close = significant();
      if (value[0] === TokenType.String && close[0] === TokenType.CloseParen) {
        return { value: value[4].value, end: close[3] + 1 };
      }
    }
    return unsupported(at(token[2]), 'Use a literal local CSS URL.');
  }
  let start = 0;
  const segments: string[] = [];
  while (!reader.endOfFile()) {
    const token = reader.nextToken();
    if (token[0] === TokenType.AtKeyword && token[4].value.toLowerCase() === 'import') {
      const target = significant();
      const href = target[0] === TokenType.String ? target[4].value : url(target).value;
      const next = significant();
      if (next[0] !== TokenType.Semicolon && next[0] !== TokenType.EOF)
        unsupported(at(token[2]), 'Use an unqualified local CSS import.');
      const child = assets.code(at(target[2]), href, 'text/css');
      segments.push(
        css.slice(start, token[2]),
        styles(assets, child.text, { path: child.path }, [...chain, origin.path]),
      );
      start = next[0] === TokenType.EOF ? css.length : next[3] + 1;
    } else if (
      token[0] === TokenType.Function &&
      ['image', 'image-set', '-webkit-image-set', 'src'].includes(token[4].value.toLowerCase())
    ) {
      unsupported(at(token[2]), 'Use url() to reference embedded media.');
    } else if (
      token[0] === TokenType.URL ||
      (token[0] === TokenType.Function && token[4].value.toLowerCase() === 'url')
    ) {
      const { value, end } = url(token);
      if (/^#[\p{L}\p{N}._:-]+$/u.test(value)) continue;
      const data = assets.dataURL(at(token[2]), value, ['font/', 'image/']);
      segments.push(css.slice(start, token[2]), 'url("', data, '")');
      start = end;
    }
  }
  segments.push(css.slice(start));
  return segments.join('');
}
