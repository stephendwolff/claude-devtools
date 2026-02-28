/**
 * SourceBadgePopover - Interactive source badge with popover menu for layer operations.
 *
 * Click the badge to see context-aware actions:
 * - user: Copy to Local, Remove from User
 * - local: Copy to User, Remove from Local
 * - project: Copy to User, Copy to Local
 * - managed: Copy to User, Copy to Local
 * - default: no popover (nothing to move)
 *
 * Also includes "Manage Layers..." to open the bulk panel.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { Copy, Layers, Trash2 } from 'lucide-react';

import { SourceBadge } from './SourceBadge';

import type { ClaudeConfigLevel } from '@shared/types/claudeConfig';

interface LayerAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  targetLevel?: 'user' | 'local';
  isRemove?: boolean;
  isSeparator?: boolean;
  isManageLayers?: boolean;
}

function getActionsForLevel(level: ClaudeConfigLevel): LayerAction[] {
  const iconSize = 'size-3';

  switch (level) {
    case 'user':
      return [
        {
          id: 'copy-to-local',
          label: 'Copy to Local',
          icon: <Copy className={iconSize} />,
          targetLevel: 'local',
        },
        {
          id: 'remove-from-user',
          label: 'Remove from User',
          icon: <Trash2 className={iconSize} />,
          isRemove: true,
        },
        { id: 'sep', label: '', icon: null, isSeparator: true },
        {
          id: 'manage-layers',
          label: 'Manage Layers...',
          icon: <Layers className={iconSize} />,
          isManageLayers: true,
        },
      ];
    case 'local':
      return [
        {
          id: 'copy-to-user',
          label: 'Copy to User',
          icon: <Copy className={iconSize} />,
          targetLevel: 'user',
        },
        {
          id: 'remove-from-local',
          label: 'Remove from Local',
          icon: <Trash2 className={iconSize} />,
          isRemove: true,
        },
        { id: 'sep', label: '', icon: null, isSeparator: true },
        {
          id: 'manage-layers',
          label: 'Manage Layers...',
          icon: <Layers className={iconSize} />,
          isManageLayers: true,
        },
      ];
    case 'project':
      return [
        {
          id: 'copy-to-user',
          label: 'Copy to User',
          icon: <Copy className={iconSize} />,
          targetLevel: 'user',
        },
        {
          id: 'copy-to-local',
          label: 'Copy to Local',
          icon: <Copy className={iconSize} />,
          targetLevel: 'local',
        },
        { id: 'sep', label: '', icon: null, isSeparator: true },
        {
          id: 'manage-layers',
          label: 'Manage Layers...',
          icon: <Layers className={iconSize} />,
          isManageLayers: true,
        },
      ];
    case 'managed':
      return [
        {
          id: 'copy-to-user',
          label: 'Copy to User',
          icon: <Copy className={iconSize} />,
          targetLevel: 'user',
        },
        {
          id: 'copy-to-local',
          label: 'Copy to Local',
          icon: <Copy className={iconSize} />,
          targetLevel: 'local',
        },
        { id: 'sep', label: '', icon: null, isSeparator: true },
        {
          id: 'manage-layers',
          label: 'Manage Layers...',
          icon: <Layers className={iconSize} />,
          isManageLayers: true,
        },
      ];
    default:
      return [];
  }
}

interface SourceBadgePopoverProps {
  readonly level: ClaudeConfigLevel;
  readonly settingKey: string;
  readonly onCopyTo: (settingKey: string, targetLevel: 'user' | 'local') => void;
  readonly onRemove: (settingKey: string) => void;
  readonly onManageLayers: () => void;
}

export const SourceBadgePopover = ({
  level,
  settingKey,
  onCopyTo,
  onRemove,
  onManageLayers,
}: SourceBadgePopoverProps): React.JSX.Element | null => {
  const [open, setOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent): void => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handleEscape = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open]);

  const actions = getActionsForLevel(level);
  if (actions.length === 0) return <SourceBadge level={level} />;

  const handleAction = useCallback(
    (action: LayerAction) => {
      setOpen(false);
      if (action.isManageLayers) {
        onManageLayers();
      } else if (action.isRemove) {
        onRemove(settingKey);
      } else if (action.targetLevel) {
        onCopyTo(settingKey, action.targetLevel);
      }
    },
    [settingKey, onCopyTo, onRemove, onManageLayers]
  );

  return (
    <div className="relative inline-flex" ref={popoverRef}>
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="cursor-pointer transition-opacity hover:opacity-80"
        title="Click to manage this setting's layer"
      >
        <SourceBadge level={level} />
      </button>

      {open && (
        <div
          className="absolute left-0 top-full z-50 mt-1 min-w-[180px] rounded-md py-1 shadow-lg"
          style={{
            backgroundColor: 'var(--color-surface-overlay)',
            border: '1px solid var(--color-border-emphasis)',
          }}
        >
          {actions.map((action) => {
            if (action.isSeparator) {
              return (
                <div
                  key={action.id}
                  className="mx-2 my-1"
                  style={{ borderTop: '1px solid var(--color-border)' }}
                />
              );
            }

            return (
              <button
                key={action.id}
                onClick={() => handleAction(action)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors"
                style={{ color: action.isRemove ? '#ef4444' : 'var(--color-text-secondary)' }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLElement).style.backgroundColor =
                    'var(--color-surface-raised)';
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
                }}
              >
                {action.icon}
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
