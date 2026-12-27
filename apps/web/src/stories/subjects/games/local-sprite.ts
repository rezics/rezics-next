/** Six beats of a beacon and two distinct stills for inspecting cells outside the loop. */
export function beaconSheet() {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.translate((i % 4) * 48, Math.floor(i / 4) * 48);
    ctx.fillStyle = '#102440';
    ctx.fillRect(2, 2, 44, 44);
    ctx.fillStyle = '#295679';
    ctx.fillRect(2, 35, 44, 11);
    ctx.fillStyle = '#5cbacf';
    ctx.fillRect(6, 38, 8, 2);
    ctx.fillRect(30, 41, 12, 2);
    ctx.fillStyle = '#afdae5';
    ctx.fillRect(19, 21, 10, 16);
    ctx.fillStyle = '#da5c47';
    ctx.fillRect(19, 25, 10, 5);
    ctx.fillRect(17, 13, 14, 3);
    ctx.fillRect(21, 10, 6, 3);
    ctx.fillStyle = i === 6 ? '#ef7660' : i === 7 ? '#50f6bf' : '#ffe89e';
    ctx.fillRect(19, 16, 10, 5);
    const reach = [1, 5, 9, 13, 9, 5, 8, 8][i]!;
    for (const side of [-1, 1]) {
      ctx.fillRect(side === 1 ? 31 : 17 - reach, 17, reach, 3);
    }
    ctx.restore();
  }
  const bytes = Uint8Array.from(atob(canvas.toDataURL().split(',')[1]!), (c) => c.charCodeAt(0));
  return new File([bytes], 'beacon.png', { type: 'image/png' });
}
