/**
 * Type definitions for Claude Code's own settings files.
 *
 * These types describe the structure of Claude Code configuration:
 * - Settings file locations and their priority levels
 * - Merged/resolved settings with source attribution
 * - Schema definitions for the settings GUI
 * - Validation results for health checking
 *
 * Shared between main and renderer processes.
 */

/** Source level of a Claude Code setting */
export type ClaudeConfigLevel = 'managed' | 'user' | 'project' | 'local' | 'default';

/** A setting's effective value with its source */
export interface ResolvedSetting {
  key: string;
  value: unknown;
  level: ClaudeConfigLevel;
  /** Values from other levels (lower priority), for display */
  overrides?: { level: ClaudeConfigLevel; value: unknown }[];
}

/** Raw settings from a single file */
export interface ClaudeSettingsFile {
  level: ClaudeConfigLevel;
  path: string;
  data: Record<string, unknown>;
  exists: boolean;
}

/** Merged global config (all levels) */
export interface ClaudeGlobalConfig {
  user: ClaudeSettingsFile;
  local: ClaudeSettingsFile;
  managed: ClaudeSettingsFile;
  merged: Record<string, unknown>;
  resolved: ResolvedSetting[];
}

/** Project-scoped config */
export interface ClaudeProjectConfig {
  project: ClaudeSettingsFile;
  /** Project-local settings (.claude/settings.local.json) — machine-specific, gitignored */
  projectLocal: ClaudeSettingsFile;
  /** Global config for inheritance display */
  inherited: ClaudeGlobalConfig;
}

/** Claude Code version info */
export interface ClaudeVersionInfo {
  version: string;
  path: string;
}

/** Validation result from health checker */
export interface ClaudeConfigValidationResult {
  level: 'error' | 'warning' | 'info';
  key: string;
  message: string;
  category: 'deprecated' | 'unknown' | 'invalid' | 'type-mismatch';
  fix?: { action: 'rename' | 'remove' | 'change-type'; target?: string };
  sourceLevel: ClaudeConfigLevel;
  sourcePath: string;
}

/** Setting definition in the schema */
export type ClaudeSettingType = 'boolean' | 'string' | 'enum' | 'string[]' | 'object' | 'hooks';
export type ClaudeSettingSection =
  | 'permissions'
  | 'model'
  | 'hooks'
  | 'plugins'
  | 'environment'
  | 'advanced';

export interface ClaudeSettingDefinition {
  key: string;
  type: ClaudeSettingType;
  label: string;
  description: string;
  section: ClaudeSettingSection;
  enumValues?: string[];
  defaultValue?: unknown;
  since?: string;
  deprecatedIn?: string;
  replacedBy?: string;
}

/** Update request sent from renderer */
export interface ClaudeConfigUpdateRequest {
  level: 'user' | 'local' | 'project';
  /** Dot-path to the setting, e.g. "permissions.defaultMode" */
  keyPath: string[];
  value: unknown;
  /** Required when level is 'project' */
  projectPath?: string;
}
