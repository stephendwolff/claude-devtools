/**
 * Badge style definitions for SourceBadge component.
 * Extracted to a separate file so SourceBadge.tsx only exports React components,
 * which is required for React Fast Refresh to work correctly.
 */

import type { ClaudeConfigLevel } from '@shared/types/claudeConfig';

export const BADGE_STYLES: Record<ClaudeConfigLevel, { bg: string; text: string; label: string }> =
  {
    managed: { bg: 'rgba(161, 161, 170, 0.15)', text: '#a1a1aa', label: 'Managed' },
    user: { bg: 'rgba(96, 165, 250, 0.15)', text: '#60a5fa', label: 'Global' },
    project: { bg: 'rgba(74, 222, 128, 0.15)', text: '#4ade80', label: 'Project' },
    local: { bg: 'rgba(251, 146, 60, 0.15)', text: '#fb923c', label: 'Local' },
    default: { bg: 'rgba(161, 161, 170, 0.08)', text: '#71717a', label: 'Default' },
  };
