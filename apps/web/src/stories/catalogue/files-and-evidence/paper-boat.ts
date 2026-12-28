/** Two exports of an original paper boat. Only one pixel outside the drawing differs. */
export async function paperBoat(stray: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(1024, 512);
  ctx.scale(1.35, 1.35);
  ctx.strokeStyle = '#163744';
  ctx.lineWidth = 15;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  function draw(commands: string, fill?: string) {
    const shape = new Path2D(commands);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(shape);
    }
    ctx.stroke(shape);
  }
  draw('M-69 12 a122,122 0 1,1 244,0 a122,122 0 1,1 -244,0 Z', '#FFB947');
  draw('M-276 19 L-105 129 L-12 94 L130 125 L276 19 L170 187 L-170 187 Z', '#2A9FA2');
  draw('M-276 19 L-32 -220 L34 22 L-12 94 Z', '#FFF2D8');
  draw('M-32 -220 L134 138 L-12 94 Z', '#F06E52');
  draw('M-12 94 L276 19 L134 138 Z', '#FFDF9A');
  draw('M-173 237 Q-136 259 -98 237 T-23 237 T52 237 T127 237 T202 237');
  draw('M148 -175 Q174 -181 193 -156 Q207 -187 235 -188');
  if (stray) {
    const dot = ctx.createImageData(1, 1);
    dot.data.set([255, 0, 0, 1]);
    ctx.putImageData(dot, 23, 92);
  }
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error('Could not draw the paper boat');
  return new File([png], stray ? 'paper-boat.png' : 'paper-boat-revised.png', { type: 'image/png' });
}
