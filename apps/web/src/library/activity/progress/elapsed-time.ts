/** Only a released elapsed-seconds dimension admits a clock. Keep invalid text in the draft. */
export function measureInput(text: string, dimension?: string): string {
  const raw = text.trim();
  if (dimension !== 'elapsed_seconds') return raw;
  const clock = /^([0-9]{1,9}):([0-5][0-9]):([0-5][0-9])$/.exec(raw);
  return clock ? String(Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3])) : raw;
}

export function measureText(value: string, dimension?: string): string {
  if (dimension !== 'elapsed_seconds' || !/^(?:0|[1-9][0-9]{0,11})$/.test(value)) return value;
  const seconds = Number(value);
  const pair = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(seconds / 3600)}:${pair(Math.floor(seconds / 60) % 60)}:${pair(seconds % 60)}`;
}
