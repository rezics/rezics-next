import MarkdownIt, { type Env, type Token } from 'markdown-it';

export type Heading = {
  line: number;
  level: number;
  title: string;
  previewIndex: number;
};

export type OutlineIndex = { headings: Heading[]; previewLevels: string };

function blocks(html: boolean) {
  const parser = new MarkdownIt('commonmark', { html });
  // Keep the block source maps. No inline rendering or Document IDs are needed to navigate.
  parser.core.ruler.enableOnly(['normalize', 'block']);
  return parser;
}

const sourceParser = blocks(true);
const previewParser = blocks(false);

// Document lifts inline images into standalone blocks. One heading can
// disappear while another splits in two, leaving even the level sequence unchanged.
function projectedCount(title: string, env: Env) {
  if (!title.includes('![')) return 1;
  const inline: Token[] = [];
  previewParser.inline.parse(title, previewParser, env, inline);
  let chunks = 0;
  let hasImage = false;
  let text = false;
  for (const token of inline) {
    if (token.type === 'image') {
      hasImage = true;
      text = false;
    } else if (!text && token.nesting === 0 && token.content) {
      chunks++;
      text = true;
    }
  }
  return hasImage ? chunks : 1;
}

export function indexHeadings(source: string, fullPreview = true): OutlineIndex {
  const input = source.replace(/^\uFEFF/u, '');
  const env: Env = {};
  const tokens = sourceParser.parse(input, env);
  const headings: Heading[] = [];
  let html = false;
  for (const [index, token] of tokens.entries()) {
    if (token.type === 'html_block') html = true;
    if (token.type !== 'heading_open' || !token.map) continue;
    headings.push({
      line: token.map[0] + 1,
      level: Number(token.tag[1]),
      title: tokens[index + 1]!.content.replace(/\n/g, ' ').trim(),
      previewIndex: -1,
    });
  }
  // Excerpts begin at the chosen source line and need no global reader ordinals.
  if (!fullPreview) return { headings, previewLevels: '' };

  // Document treats HTML literally. Join the two projections by source line,
  // including any extra headings that only appear in the reader.
  const references = html ? {} : env;
  const preview = html ? previewParser.parse(input, references) : tokens;
  let next = 0;
  let previewLevels = '';
  for (const [index, token] of preview.entries()) {
    if (token.type !== 'heading_open' || !token.map) continue;
    const line = token.map[0] + 1;
    while (next < headings.length && headings[next]!.line < line) next++;
    const heading = headings[next];
    const count = projectedCount(preview[index + 1]!.content, references);
    if (count === 1 && heading?.line === line && token.tag === 'h' + heading.level) {
      heading.previewIndex = previewLevels.length;
    }
    previewLevels += token.tag.slice(1).repeat(count);
  }
  return { headings, previewLevels };
}
