/**
 * SourceBadge - Colored pill showing the source level of a Claude Code setting.
 *
 * Colors: Global=blue, Project=green, Local=orange, Managed=gray+lock, Default=dim
 */

import { Lock } from 'lucide-react';

import { BADGE_STYLES } from './sourceBadgeStyles';

import type { ClaudeConfigLevel } from '@shared/types/claudeConfig';

interface SourceBadgeProps {
  readonly level: ClaudeConfigLevel;
}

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
