const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

export function formatSize(bytes: number): string {
  const unit = bytes < 1 ? 0 : Math.min(units.length - 1, Math.floor(Math.log2(bytes) / 10));
  return amount.format(bytes / 1024 ** unit) + ' ' + units[unit];
}
