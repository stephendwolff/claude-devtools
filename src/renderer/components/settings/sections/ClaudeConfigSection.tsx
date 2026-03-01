/**
 * ClaudeConfigSection - Full form editor for managing Claude Code's own configuration.
 *
 * Displays version info, collapsible sections for each settings group (Permissions,
 * Model, Hooks, Plugins, Environment, Advanced), source badges showing where each
 * value comes from, and appropriate input controls for each setting type.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useStore } from '@renderer/store';
import { getSettingsBySection } from '@shared/claudeConfigSchema';
import { AlertTriangle, ChevronRight, Info, Loader2, XCircle } from 'lucide-react';

import { SettingRow, SettingsSectionHeader, SettingsSelect, SettingsToggle } from '../components';
import { KeyValueEditor } from '../components/KeyValueEditor';
import { LayerManagementPanel } from '../components/LayerManagementPanel';
import { SourceBadge } from '../components/SourceBadge';
import { SourceBadgePopover } from '../components/SourceBadgePopover';
import { StringListEditor } from '../components/StringListEditor';

import type {
  ClaudeConfigLevel,
  ClaudeConfigValidationResult,
  ClaudeSettingDefinition,
} from '@shared/types/claudeConfig';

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
  const validateClaudeConfig = useStore((s) => s.validateClaudeConfig);
  const validationResults = useStore((s) => s.claudeValidationResults);
  const removeClaudeSetting = useStore((s) => s.removeClaudeSetting);
  const moveClaudeSetting = useStore((s) => s.moveClaudeSetting);
  const selectedProjectPath = useStore((s) => s.selectedClaudeProjectPath);
  const projectConfigs = useStore((s) => s.claudeProjectConfigs);
  const selectClaudeProject = useStore((s) => s.selectClaudeProject);
  const updateProjectSetting = useStore((s) => s.updateClaudeProjectSetting);

  // Layer management panel visibility
  const [showLayerPanel, setShowLayerPanel] = useState(false);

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

  // Run validation when config loads or changes
  useEffect(() => {
    if (globalConfig?.user.exists && globalConfig.user.data) {
      void validateClaudeConfig(globalConfig.user.data, 'user', globalConfig.user.path);
    }
  }, [globalConfig, validateClaudeConfig]);

  // Clear project selection when the settings tab changes away from claude-config.
  // We use a ref to track mount state instead of useEffect cleanup, because
  // React StrictMode double-invokes effects (mount → unmount → remount) which
  // would immediately clear the project selection on the first mount.
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      // Defer the clear so it only runs on real unmount, not StrictMode's fake unmount
      setTimeout(() => {
        if (!isMountedRef.current) {
          selectClaudeProject(null);
        }
      }, 0);
    };
  }, [selectClaudeProject]);

  // Resolved settings lookup
  const resolved = useMemo(() => globalConfig?.resolved ?? [], [globalConfig]);
  const merged = useMemo(() => globalConfig?.merged ?? {}, [globalConfig]);

  // Project mode derived state
  const projectConfig = selectedProjectPath ? (projectConfigs[selectedProjectPath] ?? null) : null;
  const isProjectMode = !!selectedProjectPath && !!projectConfig;

  const projectMerged = useMemo(() => {
    if (!projectConfig) return merged;
    // Project-local overrides project, both override inherited globals
    return {
      ...projectConfig.inherited.merged,
      ...projectConfig.project.data,
      ...(projectConfig.projectLocal?.data ?? {}),
    };
  }, [projectConfig, merged]);

  const projectResolved = useMemo((): { key: string; level: ClaudeConfigLevel }[] => {
    if (!projectConfig) return resolved;
    const collectKeys = (obj: Record<string, unknown>, prefix: string, out: Set<string>): void => {
      for (const [k, v] of Object.entries(obj)) {
        const fullKey = prefix ? `${prefix}.${k}` : k;
        out.add(fullKey);
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          collectKeys(v as Record<string, unknown>, fullKey, out);
        }
      }
    };

    const projectKeys = new Set<string>();
    collectKeys(projectConfig.project.data, '', projectKeys);

    const localKeys = new Set<string>();
    if (projectConfig.projectLocal?.data) {
      collectKeys(projectConfig.projectLocal.data, '', localKeys);
    }

    const result: { key: string; level: ClaudeConfigLevel }[] = [
      ...projectConfig.inherited.resolved.map((r) => ({ key: r.key, level: r.level })),
    ];

    // Project keys first, then local keys override (local > project > inherited)
    for (const key of projectKeys) {
      const existingIdx = result.findIndex((r) => r.key === key);
      if (existingIdx >= 0) {
        result[existingIdx] = { key, level: 'project' };
      } else {
        result.push({ key, level: 'project' });
      }
    }
    for (const key of localKeys) {
      const existingIdx = result.findIndex((r) => r.key === key);
      if (existingIdx >= 0) {
        result[existingIdx] = { key, level: 'local' };
      } else {
        result.push({ key, level: 'local' });
      }
    }

    return result;
  }, [projectConfig, resolved]);

  const projectName = selectedProjectPath
    ? (selectedProjectPath.replace(/\\/g, '/').split('/').filter(Boolean).pop() ??
      selectedProjectPath)
    : '';

  // Index validation results by key for per-field lookup
  const validationsByKey = useMemo(() => {
    const map: Record<string, ClaudeConfigValidationResult[]> = {};
    for (const result of validationResults) {
      if (!map[result.key]) map[result.key] = [];
      map[result.key].push(result);
    }
    return map;
  }, [validationResults]);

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

  // Copy a setting value to a target layer (no removal from source)
  const handleCopyTo = useCallback(
    (settingKey: string, targetLevel: 'user' | 'local') => {
      const resolvedSetting = resolved.find((r) => r.key === settingKey);
      if (!resolvedSetting) return;
      const keyPath = settingKey.split('.');
      void updateGlobalSetting(targetLevel, keyPath, resolvedSetting.value);
    },
    [resolved, updateGlobalSetting]
  );

  // Remove a setting from its current layer
  const handleRemove = useCallback(
    (settingKey: string) => {
      const resolvedSetting = resolved.find((r) => r.key === settingKey);
      if (!resolvedSetting) return;
      const level = resolvedSetting.level;
      if (level !== 'user' && level !== 'local') return;
      const keyPath = settingKey.split('.');
      void removeClaudeSetting(level, keyPath);
    },
    [resolved, removeClaudeSetting]
  );

  // Move a setting: copy to target + remove from source
  const handleMoveTo = useCallback(
    (settingKey: string, sourceLevel: ClaudeConfigLevel, targetLevel: 'user' | 'local') => {
      const keyPath = settingKey.split('.');
      void moveClaudeSetting(sourceLevel, targetLevel, keyPath, true);
    },
    [moveClaudeSetting]
  );

  const handleProjectSettingChange = useCallback(
    (key: string, value: unknown) => {
      if (!selectedProjectPath) return;
      const keyPath = key.split('.');
      void updateProjectSetting(selectedProjectPath, keyPath, value);
    },
    [selectedProjectPath, updateProjectSetting]
  );

  // ── Render layer management panel ──────────────────────────────────────

  if (showLayerPanel) {
    return (
      <LayerManagementPanel
        resolved={resolved}
        onBack={() => setShowLayerPanel(false)}
        onCopyTo={handleCopyTo}
        onMoveTo={handleMoveTo}
        onRemove={(key, level) => {
          const keyPath = key.split('.');
          void removeClaudeSetting(level, keyPath);
        }}
      />
    );
  }

  // ── Render project loading state ──────────────────────────────────────

  if (selectedProjectPath && !projectConfig) {
    return (
      <div>
        <button
          onClick={() => selectClaudeProject(null)}
          className="mb-3 flex items-center gap-1.5 text-xs transition-colors hover:opacity-80"
          style={{ color: 'var(--color-text-muted)' }}
        >
          <ChevronRight className="size-3 rotate-180" />
          Back to Global Settings
        </button>
        <div className="flex items-center gap-3 py-8" style={{ color: 'var(--color-text-muted)' }}>
          <Loader2 className="size-4 animate-spin" />
          <span className="text-sm">Loading project settings...</span>
        </div>
      </div>
    );
  }

  // ── Render project config view ────────────────────────────────────────

  if (isProjectMode) {
    return (
      <div>
        {/* Project header banner */}
        <div
          className="mb-5 rounded-lg px-4 py-3"
          style={{
            backgroundColor: 'rgba(74, 222, 128, 0.06)',
            border: '1px solid rgba(74, 222, 128, 0.25)',
          }}
        >
          <button
            onClick={() => selectClaudeProject(null)}
            className="mb-2 flex items-center gap-1.5 text-xs transition-colors hover:opacity-80"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <ChevronRight className="size-3 rotate-180" />
            Back to Global Settings
          </button>
          <div className="flex items-center gap-2">
            <SourceBadge level="project" />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>
              {projectName}
            </h2>
          </div>
          <p className="mt-1.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
            Editing{' '}
            <code
              className="rounded px-1 py-0.5 font-mono text-[10px]"
              style={{ backgroundColor: 'var(--color-surface-raised)' }}
            >
              .claude/settings.json
            </code>
            {projectConfig.projectLocal?.exists && (
              <>
                {' '}
                +{' '}
                <code
                  className="rounded px-1 py-0.5 font-mono text-[10px]"
                  style={{ backgroundColor: 'var(--color-surface-raised)' }}
                >
                  .claude/settings.local.json
                </code>
              </>
            )}
            . Settings at 50% opacity are inherited from global config and read-only here.
          </p>
        </div>

        {/* Collapsible sections — same as global but with project data */}
        {SECTIONS.map((section) => {
          const settings = getSettingsBySection(section.id as ClaudeSettingDefinition['section']);
          if (settings.length === 0) return null;

          return (
            <CollapsibleSection
              key={section.id}
              title={section.title}
              expanded={!!expandedSections[section.id]}
              onToggle={() => toggleSection(section.id)}
            >
              {settings.map((def) => {
                const sourceLevel = getSourceLevel(def.key, projectResolved);
                const isProjectLevel = sourceLevel === 'project';
                const isInherited = !isProjectLevel && sourceLevel !== 'default';

                return (
                  <div key={def.key} style={{ opacity: isInherited ? 0.5 : 1 }}>
                    <SettingField
                      definition={def}
                      value={getNestedValue(projectMerged, def.key)}
                      sourceLevel={sourceLevel}
                      disabled={isInherited}
                      onChange={(value) => handleProjectSettingChange(def.key, value)}
                      onCopyTo={() => {
                        /* Copy/remove/manage are global-only operations */
                      }}
                      onRemove={() => {}}
                      onManageLayers={() => {}}
                    />
                  </div>
                );
              })}
            </CollapsibleSection>
          );
        })}
      </div>
    );
  }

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
                  validations={validationsByKey[def.key]}
                  onCopyTo={handleCopyTo}
                  onRemove={handleRemove}
                  onManageLayers={() => setShowLayerPanel(true)}
                />
              ))}
            </CollapsibleSection>
          );
        })}
    </div>
  );
};

// ── Validation message display ────────────────────────────────────────────────

interface ValidationMessagesProps {
  readonly validations: ClaudeConfigValidationResult[];
}

const ValidationMessages = ({ validations }: ValidationMessagesProps): React.JSX.Element | null => {
  if (validations.length === 0) return null;

  return (
    <div className="mt-1.5 space-y-1">
      {validations.map((v, i) => {
        if (v.level === 'error') {
          return (
            <div key={i} className="flex items-start gap-1.5 text-xs" style={{ color: '#ef4444' }}>
              <XCircle className="mt-0.5 size-3 shrink-0" />
              <span>{v.message}</span>
            </div>
          );
        }
        if (v.level === 'warning') {
          return (
            <div
              key={i}
              className="flex items-start gap-1.5 rounded px-2 py-1 text-xs"
              style={{
                backgroundColor: 'rgba(234, 179, 8, 0.1)',
                color: '#eab308',
                border: '1px solid rgba(234, 179, 8, 0.2)',
              }}
            >
              <AlertTriangle className="mt-0.5 size-3 shrink-0" />
              <span>
                {v.message}
                {v.fix?.target && (
                  <span style={{ color: 'rgba(234, 179, 8, 0.7)' }}>
                    {' '}
                    — migrate to <code className="font-mono">{v.fix.target}</code>
                  </span>
                )}
              </span>
            </div>
          );
        }
        // info level
        return (
          <div
            key={i}
            className="flex items-start gap-1.5 text-xs"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Info className="mt-0.5 size-3 shrink-0" />
            <span>{v.message}</span>
          </div>
        );
      })}
    </div>
  );
};

// ── Helper: get border style for validation level ─────────────────────────────

function getValidationBorderStyle(
  validations?: ClaudeConfigValidationResult[]
): string | undefined {
  if (!validations || validations.length === 0) return undefined;
  const hasError = validations.some((v) => v.level === 'error');
  if (hasError) return '1px solid rgba(239, 68, 68, 0.5)';
  const hasWarning = validations.some((v) => v.level === 'warning');
  if (hasWarning) return '1px solid rgba(234, 179, 8, 0.4)';
  return undefined;
}

// ── Setting field renderer ────────────────────────────────────────────────────

interface SettingFieldProps {
  readonly definition: ClaudeSettingDefinition;
  readonly value: unknown;
  readonly sourceLevel: ClaudeConfigLevel;
  readonly disabled: boolean;
  readonly onChange: (value: unknown) => void;
  readonly validations?: ClaudeConfigValidationResult[];
  readonly onCopyTo: (settingKey: string, targetLevel: 'user' | 'local') => void;
  readonly onRemove: (settingKey: string) => void;
  readonly onManageLayers: () => void;
}

const SettingField = ({
  definition,
  value,
  sourceLevel,
  disabled,
  onChange,
  validations,
  onCopyTo,
  onRemove,
  onManageLayers,
}: SettingFieldProps): React.JSX.Element => {
  const { type, label, description, enumValues, defaultValue } = definition;
  const fieldValidations = validations ?? [];
  const borderOverride = getValidationBorderStyle(validations);

  // Render label with source badge
  const labelWithBadge = (
    <span className="inline-flex items-center gap-2">
      {label}
      {sourceLevel !== 'default' && (
        <SourceBadgePopover
          level={sourceLevel}
          settingKey={definition.key}
          onCopyTo={onCopyTo}
          onRemove={onRemove}
          onManageLayers={onManageLayers}
        />
      )}
    </span>
  );

  switch (type) {
    case 'boolean':
      return (
        <div>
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
          <ValidationMessages validations={fieldValidations} />
        </div>
      );

    case 'enum':
      return (
        <div>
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
          <ValidationMessages validations={fieldValidations} />
        </div>
      );

    case 'string':
      return (
        <div>
          <SettingRow label="" description={description}>
            <div className="flex items-center gap-3">
              <span className="shrink-0 text-sm" style={{ color: 'var(--color-text)' }}>
                {labelWithBadge}
              </span>
              <StringInput
                value={typeof value === 'string' ? value : ''}
                onChange={(v) => onChange(v)}
                disabled={disabled}
                borderOverride={borderOverride}
              />
            </div>
          </SettingRow>
          <ValidationMessages validations={fieldValidations} />
        </div>
      );

    case 'string[]':
      return (
        <div
          className="border-b py-3"
          style={{
            borderColor: borderOverride ? undefined : 'var(--color-border-subtle)',
            border: borderOverride,
            borderRadius: borderOverride ? '0.375rem' : undefined,
            padding: borderOverride ? '0.75rem' : undefined,
          }}
        >
          <div className="mb-2 flex items-center gap-2">
            <span className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
              {label}
            </span>
            {sourceLevel !== 'default' && (
              <SourceBadgePopover
                level={sourceLevel}
                settingKey={definition.key}
                onCopyTo={onCopyTo}
                onRemove={onRemove}
                onManageLayers={onManageLayers}
              />
            )}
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
          <ValidationMessages validations={fieldValidations} />
        </div>
      );

    case 'object':
      return (
        <div
          className="border-b py-3"
          style={{
            borderColor: borderOverride ? undefined : 'var(--color-border-subtle)',
            border: borderOverride,
            borderRadius: borderOverride ? '0.375rem' : undefined,
            padding: borderOverride ? '0.75rem' : undefined,
          }}
        >
          <div className="mb-2 flex items-center gap-2">
            <span className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
              {label}
            </span>
            {sourceLevel !== 'default' && (
              <SourceBadgePopover
                level={sourceLevel}
                settingKey={definition.key}
                onCopyTo={onCopyTo}
                onRemove={onRemove}
                onManageLayers={onManageLayers}
              />
            )}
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
          <ValidationMessages validations={fieldValidations} />
        </div>
      );

    case 'hooks':
      return (
        <div
          className="border-b py-3"
          style={{
            borderColor: borderOverride ? undefined : 'var(--color-border-subtle)',
            border: borderOverride,
            borderRadius: borderOverride ? '0.375rem' : undefined,
            padding: borderOverride ? '0.75rem' : undefined,
          }}
        >
          <div className="mb-2 flex items-center gap-2">
            <span className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
              {label}
            </span>
            {sourceLevel !== 'default' && (
              <SourceBadgePopover
                level={sourceLevel}
                settingKey={definition.key}
                onCopyTo={onCopyTo}
                onRemove={onRemove}
                onManageLayers={onManageLayers}
              />
            )}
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
          <ValidationMessages validations={fieldValidations} />
        </div>
      );

    default:
      return (
        <div>
          <SettingRow label={label} description={description}>
            <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Unsupported type: {type}
            </span>
          </SettingRow>
          <ValidationMessages validations={fieldValidations} />
        </div>
      );
  }
};

// ── String input for simple string settings ───────────────────────────────────

interface StringInputProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled: boolean;
  readonly borderOverride?: string;
}

const StringInput = ({
  value,
  onChange,
  disabled,
  borderOverride,
}: StringInputProps): React.JSX.Element => {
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
        border: borderOverride ?? '1px solid var(--color-border)',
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
