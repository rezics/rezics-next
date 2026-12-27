/** A transparent inventory icon, drawn independently of the model and its pose. */
export async function lanternIllustration() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  ctx.lineJoin = 'round';
  const ink = '#14243c';
  const navy = '#254764';
  const gold = '#f4a945';
  const gleam = '#ffe296';
  function draw(path: string, fill: string | CanvasGradient, line = 0) {
    const shape = new Path2D(path);
    ctx.fillStyle = fill;
    ctx.fill(shape);
    if (line) {
      ctx.lineWidth = line;
      ctx.strokeStyle = ink;
      ctx.stroke(shape);
    }
  }
  draw('M70 108 V77 A58 58 0 0 1 186 77 V108 H177 V77 A49 49 0 0 0 79 77 V108 Z', gold, 4);
  draw('M72 80 V77 A56 56 0 0 1 128 21 A60 60 0 0 0 75 80 Z', gleam);
  draw('M108 56 H148 V86 H108 Z', navy, 4);
  for (const x of [113, 125, 137]) draw(`M${x} 62 h6 v10 h-6 Z`, ink);
  draw('M103 59 V53 L111 48 H145 L153 53 V59 Z', gold, 4);
  draw('M108 54 L114 50 H137 L140 54 Z', gleam);
  draw('M75 103 L108 77 H148 L181 103 Z', navy, 4);
  draw('M90 101 L112 81 H120 L107 101 Z', '#5b93aa');
  draw('M133 80 H147 L174 101 H147 Z', ink);
  const glow = ctx.createRadialGradient(122, 148, 9, 128, 150, 56);
  glow.addColorStop(0, '#fffcd9');
  glow.addColorStop(0.5, '#ffcf52');
  glow.addColorStop(1, '#e75922');
  draw('M89 110 H167 Q180 152 167 194 H89 Q76 152 89 110 Z', glow, 5);
  for (let y = 122; y < 190; y += 12) draw(`M87 ${y} q41 6 82 0 q-41 12 -82 0`, '#fff6b36b');
  draw('M88 150 Q89 118 97 119 L94 147 Z M110 139 L114 120 H123 L118 135 Z', '#fffdd2');
  draw('M81 148 Q128 156 175 148 V154 Q128 162 81 154 Z', gold, 2);
  for (const x of [75, 104, 144, 173]) {
    draw(`M${x} 110 h8 v84 h-8 Z`, gold, 3);
    draw(`M${x + 1} 116 h2 v64 h-2 Z`, gleam);
  }
  draw('M67 102 H189 L184 113 H72 Z M79 189 H177 L171 201 H85 Z', gold, 4);
  draw('M86 199 H170 L183 213 V227 L177 233 H79 L73 227 V213 Z', navy, 5);
  draw('M145 202 H169 L180 214 V226 L175 230 H150 Z', ink);
  draw('M84 212 L93 202 H113 L106 212 Z M82 220 H104 V227 H82 Z', '#5b93aa');
  draw('M71 211 H185 V217 H71 Z M71 226 H185 V233 H71 Z', gold, 3);
  for (const y of [104, 191, 213, 228]) draw(`M86 ${y} h24 v2 h-24 Z`, gleam);
  for (const [x, y] of [
    [46, 137],
    [211, 166],
    [192, 56],
  ] as const) {
    draw(`M${x} ${y} l4 12 9 4 -9 4 -4 12 -4 -12 -9 -4 9 -4 Z`, gleam, 3);
  }
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error('Could not draw the lantern icon');
  return new File([png], 'signal-lantern.png', { type: 'image/png' });
}
