/**
 * ClaudeConfigSection - Full form editor for managing Claude Code's own configuration.
 *
 * Displays version info, collapsible sections for each settings group (Permissions,
 * Model, Hooks, Plugins, Environment, Advanced), source badges showing where each
 * value comes from, and appropriate input controls for each setting type.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { useStore } from '@renderer/store';
import { getSettingsBySection } from '@shared/claudeConfigSchema';
import { ChevronRight, Loader2 } from 'lucide-react';

import { SettingRow, SettingsSectionHeader, SettingsSelect, SettingsToggle } from '../components';
import { KeyValueEditor } from '../components/KeyValueEditor';
import { SourceBadge } from '../components/SourceBadge';
import { StringListEditor } from '../components/StringListEditor';

import type { ClaudeConfigLevel, ClaudeSettingDefinition } from '@shared/types/claudeConfig';

// ── Section configuration ─────────────────────────────────────────────────────

interface SectionConfig {
  id: string;
  title: string;
}

const SECTIONS: SectionConfig[] = [
  { id: 'permissions', title: 'Permissions' },
  { id: 'model', title: 'Model' },
  { id: 'hooks', title: 'Hooks' },
  { id: 'plugins', title: 'Plugins' },
  { id: 'environment', title: 'Environment' },
  { id: 'advanced', title: 'Advanced' },
];

// ── Helper: resolve the source level for a setting key ────────────────────────

function getSourceLevel(
  key: string,
  resolved: { key: string; level: ClaudeConfigLevel }[]
): ClaudeConfigLevel {
  const found = resolved.find((r) => r.key === key);
  return found?.level ?? 'default';
}

// ── Helper: get value from merged config using dot-path key ───────────────────

function getNestedValue(obj: Record<string, unknown>, dotPath: string): unknown {
  const parts = dotPath.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

// ── Collapsible section header ────────────────────────────────────────────────

interface CollapsibleSectionProps {
  readonly title: string;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly children: React.ReactNode;
}

const CollapsibleSection = ({
  title,
  expanded,
  onToggle,
  children,
}: CollapsibleSectionProps): React.JSX.Element => (
  <div>
    <button
      onClick={onToggle}
      className="flex w-full items-center gap-2 py-2 transition-colors hover:opacity-80"
    >
      <ChevronRight
        className={`size-3.5 transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`}
        style={{ color: 'var(--color-text-muted)' }}
      />
      <SettingsSectionHeader title={title} />
    </button>
    {expanded && <div>{children}</div>}
  </div>
);

// ── Main component ────────────────────────────────────────────────────────────

export const ClaudeConfigSection = (): React.JSX.Element => {
  const claudeVersion = useStore((s) => s.claudeVersion);
  const globalConfig = useStore((s) => s.claudeGlobalConfig);
  const loading = useStore((s) => s.claudeConfigLoading);
  const error = useStore((s) => s.claudeConfigError);
  const fetchVersion = useStore((s) => s.fetchClaudeVersion);
  const fetchGlobal = useStore((s) => s.fetchClaudeGlobalConfig);
  const updateGlobalSetting = useStore((s) => s.updateClaudeGlobalSetting);

  // Expanded state for collapsible sections
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    permissions: true,
    model: true,
  });

  const toggleSection = useCallback((sectionId: string) => {
    setExpandedSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  }, []);

  // Fetch data on mount
  useEffect(() => {
    void fetchVersion();
    void fetchGlobal();
  }, [fetchVersion, fetchGlobal]);

  // Refresh on window focus (handles external edits)
  useEffect(() => {
    const handleFocus = (): void => {
      void fetchGlobal();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [fetchGlobal]);

  // Resolved settings lookup
  const resolved = useMemo(() => globalConfig?.resolved ?? [], [globalConfig]);
  const merged = useMemo(() => globalConfig?.merged ?? {}, [globalConfig]);

  // Determine if a setting is managed (read-only)
  const isManaged = useCallback(
    (key: string): boolean => getSourceLevel(key, resolved) === 'managed',
    [resolved]
  );

  // Handle setting changes — always write to 'user' level for now
  const handleSettingChange = useCallback(
    (key: string, value: unknown) => {
      const keyPath = key.split('.');
      void updateGlobalSetting('user', keyPath, value);
    },
    [updateGlobalSetting]
  );

  // ── Render loading state ────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex items-center gap-3 py-8" style={{ color: 'var(--color-text-muted)' }}>
        <Loader2 className="size-4 animate-spin" />
        <span className="text-sm">Loading Claude Code settings...</span>
      </div>
    );
  }

  // ── Render error state ──────────────────────────────────────────────────

  if (error) {
    return (
      <div className="rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2">
        <p className="text-sm text-red-400">{error}</p>
      </div>
    );
  }

  // ── Render form ─────────────────────────────────────────────────────────

  return (
    <div>
      {/* Version header */}
      <div className="mb-4 flex items-center gap-3">
        {claudeVersion ? (
          <span
            className="rounded-md px-3 py-1.5 text-sm font-medium"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text)',
              border: '1px solid var(--color-border-emphasis)',
            }}
          >
            Claude Code v{claudeVersion.version}
          </span>
        ) : (
          <span
            className="rounded-md px-3 py-1.5 text-sm"
            style={{
              backgroundColor: 'rgba(234, 179, 8, 0.1)',
              color: '#eab308',
              border: '1px solid rgba(234, 179, 8, 0.2)',
            }}
          >
            Claude Code not found on PATH
          </span>
        )}
      </div>

      {/* File sources summary */}
      {globalConfig && (
        <div
          className="mb-6 flex flex-wrap gap-2 text-xs"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {globalConfig.user.exists && (
            <span
              className="rounded px-2 py-0.5"
              style={{ backgroundColor: 'var(--color-surface-raised)' }}
            >
              User: {globalConfig.user.path.replace(/^.*[/\\]/, '')}
            </span>
          )}
          {globalConfig.local.exists && (
            <span
              className="rounded px-2 py-0.5"
              style={{ backgroundColor: 'var(--color-surface-raised)' }}
            >
              Local: {globalConfig.local.path.replace(/^.*[/\\]/, '')}
            </span>
          )}
          {globalConfig.managed.exists && (
            <span
              className="rounded px-2 py-0.5"
              style={{ backgroundColor: 'var(--color-surface-raised)' }}
            >
              Managed: {globalConfig.managed.path.replace(/^.*[/\\]/, '')}
            </span>
          )}
        </div>
      )}

      {/* Collapsible sections */}
      {globalConfig &&
        SECTIONS.map((section) => {
          const settings = getSettingsBySection(section.id as ClaudeSettingDefinition['section']);
          if (settings.length === 0) return null;

          return (
            <CollapsibleSection
              key={section.id}
              title={section.title}
              expanded={!!expandedSections[section.id]}
              onToggle={() => toggleSection(section.id)}
            >
              {settings.map((def) => (
                <SettingField
                  key={def.key}
                  definition={def}
                  value={getNestedValue(merged, def.key)}
                  sourceLevel={getSourceLevel(def.key, resolved)}
                  disabled={isManaged(def.key)}
                  onChange={(value) => handleSettingChange(def.key, value)}
                />
              ))}
            </CollapsibleSection>
          );
        })}
    </div>
  );
};

// ── Setting field renderer ────────────────────────────────────────────────────

interface SettingFieldProps {
  readonly definition: ClaudeSettingDefinition;
  readonly value: unknown;
  readonly sourceLevel: ClaudeConfigLevel;
  readonly disabled: boolean;
  readonly onChange: (value: unknown) => void;
}

const SettingField = ({
  definition,
  value,
  sourceLevel,
  disabled,
  onChange,
}: SettingFieldProps): React.JSX.Element => {
  const { type, label, description, enumValues, defaultValue } = definition;

  // Render label with source badge
  const labelWithBadge = (
    <span className="inline-flex items-center gap-2">
      {label}
      {sourceLevel !== 'default' && <SourceBadge level={sourceLevel} />}
    </span>
  );

  switch (type) {
    case 'boolean':
      return (
        <SettingRow label="" description={description}>
          <div className="flex items-center gap-3">
            <span className="text-sm" style={{ color: 'var(--color-text)' }}>
              {labelWithBadge}
            </span>
            <SettingsToggle
              enabled={typeof value === 'boolean' ? value : ((defaultValue as boolean) ?? false)}
              onChange={(v) => onChange(v)}
              disabled={disabled}
            />
          </div>
        </SettingRow>
      );

    case 'enum':
      return (
        <SettingRow label="" description={description}>
          <div className="flex items-center gap-3">
            <span className="text-sm" style={{ color: 'var(--color-text)' }}>
              {labelWithBadge}
            </span>
            <SettingsSelect
              value={typeof value === 'string' ? value : ((defaultValue as string) ?? '')}
              options={(enumValues ?? []).map((v) => ({ value: v, label: v }))}
              onChange={(v) => onChange(v)}
              disabled={disabled}
            />
          </div>
        </SettingRow>
      );

    case 'string':
      return (
        <SettingRow label="" description={description}>
          <div className="flex items-center gap-3">
            <span className="shrink-0 text-sm" style={{ color: 'var(--color-text)' }}>
              {labelWithBadge}
            </span>
            <StringInput
              value={typeof value === 'string' ? value : ''}
              onChange={(v) => onChange(v)}
              disabled={disabled}
            />
          </div>
        </SettingRow>
      );

    case 'string[]':
      return (
        <div className="border-b py-3" style={{ borderColor: 'var(--color-border-subtle)' }}>
          <div className="mb-2 flex items-center gap-2">
            <span className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
              {label}
            </span>
            {sourceLevel !== 'default' && <SourceBadge level={sourceLevel} />}
          </div>
          {description && (
            <p className="mb-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {description}
            </p>
          )}
          <StringListEditor
            items={Array.isArray(value) ? (value as string[]) : []}
            onChange={(items) => onChange(items)}
            placeholder={`Add ${label.toLowerCase()}...`}
            disabled={disabled}
          />
        </div>
      );

    case 'object':
      return (
        <div className="border-b py-3" style={{ borderColor: 'var(--color-border-subtle)' }}>
          <div className="mb-2 flex items-center gap-2">
            <span className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
              {label}
            </span>
            {sourceLevel !== 'default' && <SourceBadge level={sourceLevel} />}
          </div>
          {description && (
            <p className="mb-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {description}
            </p>
          )}
          <KeyValueEditor
            data={
              value && typeof value === 'object' && !Array.isArray(value)
                ? (value as Record<string, unknown>)
                : {}
            }
            onChange={(data) => onChange(data)}
            disabled={disabled}
          />
        </div>
      );

    case 'hooks':
      return (
        <div className="border-b py-3" style={{ borderColor: 'var(--color-border-subtle)' }}>
          <div className="mb-2 flex items-center gap-2">
            <span className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
              {label}
            </span>
            {sourceLevel !== 'default' && <SourceBadge level={sourceLevel} />}
          </div>
          {description && (
            <p className="mb-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {description}
            </p>
          )}
          <HooksDisplay
            data={
              value && typeof value === 'object' && !Array.isArray(value)
                ? (value as Record<string, unknown>)
                : {}
            }
          />
        </div>
      );

    default:
      return (
        <SettingRow label={label} description={description}>
          <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
            Unsupported type: {type}
          </span>
        </SettingRow>
      );
  }
};

// ── String input for simple string settings ───────────────────────────────────

interface StringInputProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled: boolean;
}

const StringInput = ({ value, onChange, disabled }: StringInputProps): React.JSX.Element => {
  const [localValue, setLocalValue] = useState(value);

  // Sync with external value changes
  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  const handleBlur = useCallback(() => {
    if (localValue !== value) {
      onChange(localValue);
    }
  }, [localValue, value, onChange]);

  return (
    <input
      type="text"
      value={localValue}
      onChange={(e) => setLocalValue(e.target.value)}
      onBlur={handleBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleBlur();
        }
      }}
      disabled={disabled}
      className="w-48 rounded px-2 py-1 text-xs outline-none"
      style={{
        backgroundColor: 'var(--color-surface-raised)',
        color: 'var(--color-text)',
        border: '1px solid var(--color-border)',
        opacity: disabled ? 0.5 : 1,
      }}
    />
  );
};

// ── Hooks display (read-only view of hooks configuration) ─────────────────────

interface HooksDisplayProps {
  readonly data: Record<string, unknown>;
}

const HooksDisplay = ({ data }: HooksDisplayProps): React.JSX.Element => {
  const entries = Object.entries(data);

  if (entries.length === 0) {
    return (
      <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
        No hooks configured
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {entries.map(([hookName, hookConfig]) => (
        <div
          key={hookName}
          className="rounded px-3 py-2"
          style={{
            backgroundColor: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div
            className="mb-1 text-xs font-medium"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            {hookName}
          </div>
          <pre className="overflow-x-auto text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
            {JSON.stringify(hookConfig, null, 2)}
          </pre>
        </div>
      ))}
    </div>
  );
};
