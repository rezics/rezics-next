/** Native text bounds count Unicode code points, including intentional spaces. */
export function questionTextLimit(field: 'label' | 'meaning') {
  return field === 'label' ? 200 : 2000;
}
