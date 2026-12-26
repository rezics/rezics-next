/** Keep the ending visible when repeated paragraphs start alike. Split only between code points. */
export function passageLabel(text: string) {
  if (text.length <= 72) return text;
  const points = Array.from(text);
  if (points.length <= 72) return text;
  const start = points.slice(0, 40).join('').replace(/\s\S{0,8}$/, '');
  const end = points.slice(-28).join('').replace(/^\S{0,8}\s/, '');
  return start + ' … ' + end;
}
