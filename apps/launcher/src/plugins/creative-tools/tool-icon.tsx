import type { CreativeTool } from '@rezics/launcher-contract';

const colors = ['#2959bb', '#6147b5', '#146c78', '#b44573', '#b64b10', '#315887', '#43485f'];

export function ToolIcon({ tool, className = 'size-full' }: { tool: CreativeTool; className?: string }) {
  let key = 0;
  for (const char of tool.id) key = (31 * key + char.charCodeAt(0)) >>> 0;
  const initial = Array.from(tool.name.trim())[0]?.toUpperCase();
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="10" fill={colors[key % colors.length]} />
      <text x="20" y="27" textAnchor="middle" fontSize="20" fontWeight="720" fill="white">
        {initial}
      </text>
    </svg>
  );
}
