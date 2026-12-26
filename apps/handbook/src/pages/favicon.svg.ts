import mark from '../../../../packages/ui/brand/rezics.svg?raw';

export function GET() {
  return new Response(mark, { headers: { 'Content-Type': 'image/svg+xml' } });
}
