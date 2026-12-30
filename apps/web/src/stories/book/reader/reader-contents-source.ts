import { fromPlainText } from '@rezics/document';
import type {
  BookChapterAddress,
  BookContentsAddress,
  BookNavigation,
  BookOccurrence,
  BookSelection,
  HostedBookSource,
} from '../../../books/reader/source';
import { courtyardChapter } from '../../../kernel/fixtures/book-reading-samples';

export type ContentsExample = 'flat' | 'nested' | 'mixed';
type Path = readonly number[];
const pageSize = 20;
const parts = ['春山初醒', '夏雨新晴', '秋水長天', '冬夜歸人'];
const volumes = ['渡口', '故園', '紙鳶', '重逢', '遠信', '夜航'];
const places = ['白石橋', '梨香院', '南書房', '西廂', '竹塢', '桃花渡', '聽雨軒', '水閣', '北山亭', '月洞門', '長廊'];
const objects = [
  '燈影',
  '舊琴',
  '朝露',
  '茶盞',
  '折扇',
  '新燕',
  '花箋',
  '春風',
  '筆墨',
  '青梅',
  '棋局',
  '簷雨',
  '殘月',
];
const firstChapters = [
  '白石橋上的風',
  '舊冊子裡藏著一朵桃花',
  '不速之客',
  '雨夜借燈',
  '南書房',
  '木匣裡的兩把鑰匙',
  '故人自江南來',
  '簾外春深',
  '誰在院子裡種了一棵梨樹',
  '西廂記夢',
  '夜渡',
  '紙鳶斷了線',
  '一封遲到三年的家書',
  '回城的路',
  '老園丁的秘密',
  '風起時，燕子歸來',
  '兩幅畫',
  '第三個名字',
  '春山遠',
  '隔牆聽雨',
];
const mixedTitles = [
  '序　花譜的來歷',
  '別卷　來往書信',
  '借來的春天',
  '未寄出的信',
  '未寄出的信',
  '小滿在臨行前的那個午後，沿著白石橋往西走了三里路，才終於找到了母親年少時曾經住過的那座庭院',
  '',
  '新雨過後',
];
const letterCount = 24;
const occurrence = (path: Path) => path.join('.');
const decode = (id: string | null) => (id ? id.split('.').map(Number) : []);
const normalize = (value: string) => value.normalize('NFKC').replace(/\s/g, '');

function caption(number: number) {
  const first = firstChapters[number - 1];
  if (first) return first;
  if (number === 8000) return '雪夜來信';
  const place = places[(number - 1) % places.length]!;
  const detail = objects[(number * 7 + Math.floor(number / places.length)) % objects.length]!;
  switch (number % 4) {
    case 1:
      return `${place}的${detail}`;
    case 2:
      return `${detail}與${place}`;
    case 3:
      return `重訪${place}`;
    default:
      return `${detail}入畫`;
  }
}

/** Coordinates are one-based within each branch. Only the mixed edition has a readable parent. */
export function contentsExample(example: ContentsExample, start: Path) {
  const nested = example === 'nested';
  const mixed = example === 'mixed';
  const widths = nested ? [parts.length, volumes.length, 32, 12] : [mixed ? 30 : 10_000];
  const count = widths.reduce((total, width) => total * width, 1) + (mixed ? letterCount : 0);
  const children = (path: Path) =>
    mixed && path.length === 1 && path[0] === 2 ? letterCount : (widths[path.length] ?? 0);
  const publication = {
    id: `courtyard-${example}`,
    structureRevisionId: `outline-${example}`,
    releaseRevisionId: `release-${example}`,
  };
  const book = {
    publicationTitle: '一庭花雨',
    currentReleaseRevisionId: publication.releaseRevisionId,
    currentStructureRevisionId: publication.structureRevisionId,
  };
  const observation = { state: 'current' } as const;

  // Translate between the tree and reading order without flattening the catalogue.
  function numberOf(path: Path) {
    if (mixed) return path[0]! + (path[0]! > 2 ? letterCount : (path[1] ?? 0));
    return 1 + path.reduce((index, value, depth) => index * widths[depth]! + value - 1, 0);
  }

  function pathOf(number: number) {
    if (mixed && number > 2) return number <= 2 + letterCount ? [2, number - 2] : [number - letterCount];
    const path: number[] = [];
    let rest = number - 1;
    for (let i = widths.length - 1; i >= 0; i--) {
      path.unshift((rest % widths[i]!) + 1);
      rest = Math.floor(rest / widths[i]!);
    }
    return path;
  }

  function title(path: Path) {
    const position = path.at(-1)!;
    if (mixed) {
      if (path.length === 2) return `第${position}封　${caption(position)}`;
      return mixedTitles[position - 1] ?? `第${position}章　${caption(position)}`;
    }
    if (!nested) return `第${position}章　${caption(position)}`;
    if (path.length === 1) return `第${position}部　${parts[position - 1]}`;
    if (path.length === 2) return `第${position}卷　${volumes[position - 1]}`;
    return `第${position}${path.length === 3 ? '章' : '節'}　${caption(numberOf(path))}`;
  }

  function contents(path: Path, selection: BookSelection | null): BookContentsAddress {
    return { kind: 'contents', publication, parentOccurrenceId: occurrence(path) || null, cursor: null, selection };
  }

  function chapter(path: Path): BookChapterAddress {
    const id = occurrence(path);
    return {
      kind: 'chapter',
      publication,
      selection: {
        occurrenceId: id,
        bodyLanguage: 'zh-Hant',
        // Synthetic identities allow a title or search page to be served without generating any prose.
        body: {
          postId: `${publication.id}-post-${id}`,
          revisionId: `${publication.id}-revision-${id}`,
          sha256: numberOf(path).toString(16).padStart(64, '0'),
        },
      },
    };
  }

  function row(path: Path, selection: BookSelection | null): BookOccurrence {
    const base = {
      occurrenceId: occurrence(path),
      parentOccurrenceId: occurrence(path.slice(0, -1)) || null,
      title: title(path),
    };
    if (!base.title) return { ...base, kind: 'unavailable' };
    if (!children(path)) return { ...base, kind: 'chapter', chapter: chapter(path) };
    const branch = contents(path, selection);
    return mixed
      ? { ...base, kind: 'container-with-body', contents: branch, chapter: chapter(path) }
      : { ...base, kind: 'container', contents: branch };
  }

  function ancestors(path: Path, selection: BookSelection | null) {
    return path.map((_, index) => {
      const parent = path.slice(0, index + 1);
      return { occurrenceId: occurrence(parent), title: title(parent), contents: contents(parent, selection) };
    });
  }

  function neighbour(number: number): BookNavigation {
    if (number < 1 || number > count) return { state: 'end' };
    const path = pathOf(number);
    const label = title(path);
    return label ? { state: 'available', title: label, address: chapter(path) } : { state: 'unavailable' };
  }

  const searchContents: NonNullable<HostedBookSource['searchContents']> = async ({ address, text, cursor }, signal) => {
    signal.throwIfAborted();
    const query = normalize(text);
    const offset = Number(cursor ?? 0);
    const end = Math.min(count, offset + pageSize);
    const rows: BookOccurrence[] = [];
    for (let number = offset + 1; number <= end; number++) {
      const path = pathOf(number);
      if (normalize(title(path)).includes(query)) rows.push(row(path, address.selection));
    }
    return {
      rows,
      ...(offset > 0 ? { previousCursor: offset === pageSize ? null : String(offset - pageSize) } : {}),
      nextCursor: end < count ? String(end) : null,
    };
  };

  const source: HostedBookSource = {
    getSnapshot: () => observation,
    subscribe: () => () => {},
    async read({ address, around, outlineWindow }, signal) {
      signal.throwIfAborted();
      const { selection } = address;
      if (address.kind === 'chapter') {
        const path = decode(address.selection.occurrenceId);
        const parent = path.slice(0, -1);
        const order = numberOf(path);
        const label = title(path);
        if (!label) return { state: 'denied' };
        // Use seeds beyond the short letters and illustrated edition in the historical book.
        const paragraphs = courtyardChapter(120 + order, '');
        if (order === 8000)
          paragraphs[0] =
            '雪落了一夜。天將明時，門環才輕輕地響了兩聲。她披衣出去，石階上一行腳印已被新雪填平了一半，門縫裡卻夾著一封尚有餘溫的信。';
        let block = 0;
        const document = fromPlainText(
          paragraphs.join('\n'),
          'text',
          () => `${address.selection.body.revisionId}-${++block}`,
        );
        return {
          state: 'ready',
          page: {
            ...book,
            kind: 'chapter',
            address,
            title: label,
            language: 'zh-Hant',
            direction: 'ltr',
            body: { document },
            ancestors: ancestors(parent, selection),
            contents: contents(parent, selection),
            previous: neighbour(order - 1),
            next: neighbour(order + 1),
          },
        };
      }

      const parent = decode(address.parentOccurrenceId);
      const size = children(parent);
      const anchor = around ? decode(around) : null;
      if (anchor && occurrence(anchor.slice(0, -1)) !== occurrence(parent)) return { state: 'not-found' };
      const offset =
        outlineWindow === 'last'
          ? Math.floor((size - 1) / pageSize) * pageSize
          : anchor
            ? Math.floor((anchor.at(-1)! - 1) / pageSize) * pageSize
            : Number(address.cursor ?? 0);
      if (!Number.isSafeInteger(offset) || offset < 0 || offset >= size) return { state: 'not-found' };
      const end = Math.min(offset + pageSize, size);
      const rows: BookOccurrence[] = [];
      for (let i = offset + 1; i <= end; i++) rows.push(row([...parent, i], selection));
      const selected = selection && decode(selection.occurrenceId);
      return {
        state: 'ready',
        page: {
          ...book,
          kind: 'contents',
          address,
          title: parent.length ? title(parent) : book.publicationTitle,
          ancestors: ancestors(parent.slice(0, -1), selection),
          rows,
          ...(offset > 0 ? { previousCursor: offset === pageSize ? null : String(offset - pageSize) } : {}),
          continuation: end < size ? { state: 'more', cursor: String(end) } : { state: 'end' },
          selected:
            selected && selection
              ? {
                  state: rows.some((entry) => entry.occurrenceId === selection.occurrenceId) ? 'here' : 'moved',
                  chapter: chapter(selected),
                  contents: contents(selected.slice(0, -1), selection),
                }
              : null,
        },
      };
    },
    // Nested and mixed examples exercise the same bidirectional metadata walk as the native source.
    ...(example === 'flat' ? { searchContents } : {}),
  };
  return { source, address: chapter(start) };
}
