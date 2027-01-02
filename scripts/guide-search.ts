export function searchKey(text: string) {
  return text.toLowerCase().replace(/[\s-]/g, '');
}

export function matches(text: string, words: string[]) {
  const key = searchKey(text);
  return words.every((word) => key.includes(searchKey(word)));
}
