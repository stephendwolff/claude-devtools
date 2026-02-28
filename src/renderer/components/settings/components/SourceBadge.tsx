/**
 * SourceBadge - Colored pill showing the source level of a Claude Code setting.
 *
 * Colors: Global=blue, Project=green, Local=orange, Managed=gray+lock, Default=dim
 */

import { Lock } from 'lucide-react';

import type { ClaudeConfigLevel } from '@shared/types/claudeConfig';

interface SourceBadgeProps {
  readonly level: ClaudeConfigLevel;
}

export const BADGE_STYLES: Record<ClaudeConfigLevel, { bg: string; text: string; label: string }> =
  {
    managed: { bg: 'rgba(161, 161, 170, 0.15)', text: '#a1a1aa', label: 'Managed' },
    user: { bg: 'rgba(96, 165, 250, 0.15)', text: '#60a5fa', label: 'Global' },
    project: { bg: 'rgba(74, 222, 128, 0.15)', text: '#4ade80', label: 'Project' },
    local: { bg: 'rgba(251, 146, 60, 0.15)', text: '#fb923c', label: 'Local' },
    default: { bg: 'rgba(161, 161, 170, 0.08)', text: '#71717a', label: 'Default' },
  };

export const SourceBadge = ({ level }: SourceBadgeProps): React.JSX.Element => {
  const style = BADGE_STYLES[level];
  return (
    <span
      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium"
      style={{ backgroundColor: style.bg, color: style.text }}
    >
      {level === 'managed' && <Lock className="size-2.5" />}
      {style.label}
    </span>
  );
};
