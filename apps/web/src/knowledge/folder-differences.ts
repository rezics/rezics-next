// Exact, ordered line anchors keep an inserted line from shifting every later passage.
// Repeated or reordered regions can stay together. No unbounded line-by-line matrix.
export function folderDifferences(saved: string, local: string) {
  const left = saved.split('\n');
  const right = local.split('\n');
  function unique(lines: string[]) {
    const index = new Map<string, number>();
    lines.forEach((line, i) => index.set(line, index.has(line) ? -1 : i));
    return index;
  }
  const before = unique(left);
  const after = unique(right);
  const differences: { saved: string; local: string; from: string; to: string; context: string | undefined }[] = [];
  let a = 0,
    b = 0;
  const range = (start: number, end: number) =>
    end === start ? '—' : end === start + 1 ? String(end) : String(start + 1) + '–' + end;
  function gap(i: number, j: number) {
    const nextA = i + 1,
      nextB = j + 1;
    while (a < i && b < j && left[a] === right[b]) {
      a++;
      b++;
    }
    while (a < i && b < j && left[i - 1] === right[j - 1]) {
      i--;
      j--;
    }
    if (a < i || b < j)
      differences.push({
        saved: left.slice(a, i).join('\n'),
        local: right.slice(b, j).join('\n'),
        from: range(a, i),
        to: range(b, j),
        context: left[a - 1],
      });
    a = nextA;
    b = nextB;
  }
  left.forEach((line, i) => {
    const j = after.get(line);
    if (line && before.get(line) === i && j !== undefined && j >= b) gap(i, j);
  });
  gap(left.length, right.length);
  return differences;
}
