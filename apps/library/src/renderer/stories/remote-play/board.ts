import type { GameText } from '../../game-text';
import type { Move } from './pair';

export type Board = { x: number; y: number; score: number };
const ports = [
  [6, 1],
  [3, 3],
  [2, 0],
  [7, 2],
  [0, 1],
] as const;

function destination({ score }: Board) {
  return ports[score % ports.length]!;
}

export function sail(board: Board, direction: Move) {
  const x = Math.max(0, Math.min(7, board.x + Number(direction === 'Right') - Number(direction === 'Left')));
  const y = Math.max(0, Math.min(3, board.y + Number(direction === 'Down') - Number(direction === 'Up')));
  const [a, b] = destination(board);
  return { x, y, score: board.score + Number(x === a && y === b) };
}

export function description(board: Board, t: GameText) {
  const [x, y] = destination(board);
  return t(
    `Boat at ${board.x + 1}, ${board.y + 1}. Beacon at ${x + 1}, ${y + 1}. ${board.score} reached.`,
    `小船在第 ${board.x + 1} 列第 ${board.y + 1} 行，信标在第 ${x + 1} 列第 ${y + 1} 行。已抵达 ${board.score} 次。`,
    `小船位於第 ${board.x + 1} 欄第 ${board.y + 1} 列，信標位於第 ${x + 1} 欄第 ${y + 1} 列。已抵達 ${board.score} 次。`,
  );
}

export function paint(board: Board, canvas: HTMLCanvasElement, t: GameText) {
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 800, 440);
  sky.addColorStop(0, '#0d223d');
  sky.addColorStop(1, '#164e60');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 800, 440);
  ctx.fillStyle = '#f8fcff';
  ctx.font = '600 24px system-ui';
  ctx.fillText(t('Beacon run', '追寻信标', '追尋信標'), 32, 43);
  ctx.font = '500 22px system-ui';
  ctx.textAlign = 'right';
  ctx.fillText(t('Beacons   ', '信标   ', '信標   ') + board.score, 766, 43);
  ctx.textAlign = 'left';
  const [x, y] = destination(board);
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.translate(78 + i * 92, 110 + j * 86);
      ctx.fillStyle = 'rgba(194,238,255,.085)';
      ctx.beginPath();
      ctx.roundRect(-42, -39, 84, 78, 14);
      ctx.fill();
      if (x === i && y === j) {
        ctx.fillStyle = '#ffd583';
        ctx.shadowColor = '#ffc260';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, 2 * Math.PI);
        ctx.fill();
        ctx.strokeStyle = '#ffc964';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 23 + Math.sin(performance.now() / 460) * 4, 0, 2 * Math.PI);
        ctx.stroke();
      } else if (board.x === i && board.y === j) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(-4, -28);
        ctx.lineTo(-4, 6);
        ctx.lineTo(-24, 6);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(2, -22);
        ctx.lineTo(20, 6);
        ctx.lineTo(2, 6);
        ctx.fill();
        ctx.fillStyle = '#87f6e3';
        ctx.beginPath();
        ctx.moveTo(-28, 11);
        ctx.lineTo(27, 11);
        ctx.lineTo(14, 24);
        ctx.lineTo(-18, 24);
        ctx.fill();
      } else if ((i + j) % 3 === 0) {
        ctx.strokeStyle = 'rgba(184,241,255,.25)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.quadraticCurveTo(-8, -8, 0, 0);
        ctx.quadraticCurveTo(8, 8, 16, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
}
