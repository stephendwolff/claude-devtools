/**
 * LayerManagementPanel - Bulk management of settings across configuration layers.
 *
 * Shows all non-default settings in a table with:
 * - Filter chips by source level (All, User, Local, Project, Managed)
 * - Checkboxes for batch selection
 * - Value preview (truncated)
 * - Batch action bar: "Copy to" and "Move to" dropdowns
 */

import { useCallback, useMemo, useState } from 'react';

import { ArrowLeft, ArrowRightLeft, Copy } from 'lucide-react';

import { SourceBadge } from './SourceBadge';

import type { ClaudeConfigLevel, ResolvedSetting } from '@shared/types/claudeConfig';

// ── Value preview helper ─────────────────────────────────────────────────────

function formatValuePreview(value: unknown): string {
  if (typeof value === 'string') {
    return value.length > 40 ? `"${value.slice(0, 37)}..."` : `"${value}"`;
  }
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return `[${String(value.length)} items]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    return `{${String(keys.length)} keys}`;
  }
  return String(value);
}

// ── Filter chip ──────────────────────────────────────────────────────────────

interface FilterChipProps {
  readonly label: string;
  readonly active: boolean;
  readonly onClick: () => void;
}

const FilterChip = ({ label, active, onClick }: FilterChipProps): React.JSX.Element => (
  <button
    onClick={onClick}
    className="rounded-full px-3 py-1 text-xs font-medium transition-colors"
    style={{
      backgroundColor: active ? 'var(--color-surface-raised)' : 'transparent',
      color: active ? 'var(--color-text)' : 'var(--color-text-muted)',
      border: `1px solid ${active ? 'var(--color-border-emphasis)' : 'var(--color-border)'}`,
    }}
  >
    {label}
  </button>
);

// ── Main panel ───────────────────────────────────────────────────────────────

interface LayerManagementPanelProps {
  readonly resolved: ResolvedSetting[];
  readonly onBack: () => void;
  readonly onCopyTo: (settingKey: string, targetLevel: 'user' | 'local') => void;
  readonly onMoveTo: (
    settingKey: string,
    sourceLevel: ClaudeConfigLevel,
    targetLevel: 'user' | 'local'
  ) => void;
  readonly onRemove: (settingKey: string, sourceLevel: 'user' | 'local') => void;
}

type FilterLevel = 'all' | ClaudeConfigLevel;

export const LayerManagementPanel = ({
  resolved,
  onBack,
  onCopyTo,
  onMoveTo,
  onRemove: _onRemove,
}: LayerManagementPanelProps): React.JSX.Element => {
  const [filter, setFilter] = useState<FilterLevel>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchTarget, setBatchTarget] = useState<'user' | 'local'>('user');

  // Only show settings that are not default (actually exist in a file)
  const nonDefaultSettings = useMemo(
    () => resolved.filter((s) => s.level !== 'default'),
    [resolved]
  );

  // Apply filter
  const filteredSettings = useMemo(
    () =>
      filter === 'all' ? nonDefaultSettings : nonDefaultSettings.filter((s) => s.level === filter),
    [nonDefaultSettings, filter]
  );

  // Available filter levels (only show chips for levels that have settings)
  const availableLevels = useMemo(() => {
    const levels = new Set(nonDefaultSettings.map((s) => s.level));
    return ['all', ...Array.from(levels)] as FilterLevel[];
  }, [nonDefaultSettings]);

  // Can all selected items be "moved" (only user/local can be removed from source)?
  const canMoveSelected = useMemo(() => {
    if (selected.size === 0) return false;
    return Array.from(selected).every((key) => {
      const setting = nonDefaultSettings.find((s) => s.key === key);
      return setting && (setting.level === 'user' || setting.level === 'local');
    });
  }, [selected, nonDefaultSettings]);

  const toggleSelect = useCallback((key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    if (selected.size === filteredSettings.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filteredSettings.map((s) => s.key)));
    }
  }, [selected.size, filteredSettings]);

  const handleBatchCopy = useCallback(() => {
    for (const key of selected) {
      onCopyTo(key, batchTarget);
    }
    setSelected(new Set());
  }, [selected, batchTarget, onCopyTo]);

  const handleBatchMove = useCallback(() => {
    for (const key of selected) {
      const setting = nonDefaultSettings.find((s) => s.key === key);
      if (setting && (setting.level === 'user' || setting.level === 'local')) {
        onMoveTo(key, setting.level, batchTarget);
      }
    }
    setSelected(new Set());
  }, [selected, batchTarget, nonDefaultSettings, onMoveTo]);

  const filterLabel = (level: FilterLevel): string => {
    if (level === 'all') return 'All';
    if (level === 'user') return 'User';
    if (level === 'local') return 'Local';
    if (level === 'project') return 'Project';
    if (level === 'managed') return 'Managed';
    return level;
  };

  return (
    <div>
      {/* Header */}
      <div className="mb-4 flex items-center gap-3">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs transition-opacity hover:opacity-80"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          <ArrowLeft className="size-3.5" />
          Back to Settings
        </button>
        <span className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
          Layer Management
        </span>
      </div>

      {/* Filter chips */}
      <div className="mb-4 flex flex-wrap gap-2">
        {availableLevels.map((level) => (
          <FilterChip
            key={level}
            label={filterLabel(level)}
            active={filter === level}
            onClick={() => setFilter(level)}
          />
        ))}
      </div>

      {/* Table */}
      {filteredSettings.length === 0 ? (
        <p className="py-4 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
          No settings found for this filter.
        </p>
      ) : (
        <div
          className="overflow-hidden rounded-md"
          style={{ border: '1px solid var(--color-border)' }}
        >
          {/* Table header */}
          <div
            className="flex items-center gap-3 px-3 py-2 text-[10px] font-medium uppercase tracking-wider"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text-muted)',
              borderBottom: '1px solid var(--color-border)',
            }}
          >
            <input
              type="checkbox"
              checked={selected.size === filteredSettings.length && filteredSettings.length > 0}
              onChange={toggleAll}
              className="size-3.5 accent-blue-500"
            />
            <span className="flex-1">Setting</span>
            <span className="w-20">Source</span>
            <span className="w-40">Value</span>
          </div>

          {/* Table rows */}
          {filteredSettings.map((setting) => (
            <div
              key={setting.key}
              className="flex items-center gap-3 px-3 py-2 transition-colors"
              role="row"
              tabIndex={0}
              style={{
                borderBottom: '1px solid var(--color-border-subtle)',
                backgroundColor: selected.has(setting.key)
                  ? 'rgba(96, 165, 250, 0.05)'
                  : 'transparent',
              }}
              onMouseEnter={(e) => {
                if (!selected.has(setting.key)) {
                  const target = e.currentTarget as HTMLElement;
                  target.style.backgroundColor = 'var(--color-surface-raised)';
                }
              }}
              onMouseLeave={(e) => {
                const target = e.currentTarget as HTMLElement;
                target.style.backgroundColor = selected.has(setting.key)
                  ? 'rgba(96, 165, 250, 0.05)'
                  : 'transparent';
              }}
            >
              <input
                type="checkbox"
                checked={selected.has(setting.key)}
                onChange={() => toggleSelect(setting.key)}
                className="size-3.5 accent-blue-500"
              />
              <span
                className="flex-1 truncate font-mono text-xs"
                style={{ color: 'var(--color-text)' }}
              >
                {setting.key}
              </span>
              <span className="w-20">
                <SourceBadge level={setting.level} />
              </span>
              <span
                className="w-40 truncate text-xs"
                style={{ color: 'var(--color-text-muted)' }}
                title={JSON.stringify(setting.value)}
              >
                {formatValuePreview(setting.value)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Batch action bar */}
      {selected.size > 0 && (
        <div
          className="mt-4 flex items-center gap-3 rounded-md px-4 py-3"
          style={{
            backgroundColor: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border-emphasis)',
          }}
        >
          <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
            {String(selected.size)} selected
          </span>

          <div className="flex items-center gap-2">
            <select
              value={batchTarget}
              onChange={(e) => setBatchTarget(e.target.value as 'user' | 'local')}
              className="rounded px-2 py-1 text-xs outline-none"
              style={{
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text)',
                border: '1px solid var(--color-border)',
              }}
            >
              <option value="user">User</option>
              <option value="local">Local</option>
            </select>

            <button
              onClick={handleBatchCopy}
              className="flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-80"
              style={{
                backgroundColor: 'rgba(96, 165, 250, 0.15)',
                color: '#60a5fa',
              }}
            >
              <Copy className="size-3" />
              Copy to
            </button>

            {canMoveSelected && (
              <button
                onClick={handleBatchMove}
                className="flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: 'rgba(251, 146, 60, 0.15)',
                  color: '#fb923c',
                }}
              >
                <ArrowRightLeft className="size-3" />
                Move to
              </button>
            )}
          </div>

          <span className="ml-auto text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
            {canMoveSelected
              ? '"Move" = copy + remove from source'
              : 'Managed/Project settings can only be copied'}
          </span>
        </div>
      )}
    </div>
  );
};
