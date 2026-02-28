/**
 * Schema definitions for Claude Code settings.
 *
 * Defines the known settings, their types, sections, and validation rules.
 * Used by the settings GUI to render form fields and validate values.
 */

import type { ClaudeSettingDefinition, ClaudeSettingSection } from './types/claudeConfig';

export const CLAUDE_SETTINGS_SCHEMA: ClaudeSettingDefinition[] = [
  // ── Permissions ───────────────────────────────────────────────────────
  {
    key: 'permissions.defaultMode',
    type: 'enum',
    label: 'Default Permission Mode',
    description: 'How Claude Code handles tool permissions by default',
    section: 'permissions',
    enumValues: ['default', 'acceptEdits', 'bypassPermissions', 'plan'],
    defaultValue: 'default',
  },
  {
    key: 'permissions.allow',
    type: 'string[]',
    label: 'Allowed Tools',
    description: 'Tools Claude can use without asking (e.g. "Bash(git:*)")',
    section: 'permissions',
    defaultValue: [],
  },
  {
    key: 'permissions.deny',
    type: 'string[]',
    label: 'Denied Tools',
    description: 'Tools Claude is never allowed to use',
    section: 'permissions',
    defaultValue: [],
  },
  {
    key: 'permissions.ask',
    type: 'string[]',
    label: 'Ask Before Using',
    description: 'Tools that require confirmation before each use',
    section: 'permissions',
    defaultValue: [],
  },
  {
    key: 'permissions.additionalDirectories',
    type: 'string[]',
    label: 'Additional Directories',
    description: 'Extra directories Claude can access beyond the project root',
    section: 'permissions',
    defaultValue: [],
  },
  {
    key: 'permissions.disableBypassPermissionsMode',
    type: 'boolean',
    label: 'Disable Bypass Permissions Mode',
    description: 'Prevent use of bypass-permissions mode entirely',
    section: 'permissions',
    defaultValue: false,
  },

  // ── Model ─────────────────────────────────────────────────────────────
  {
    key: 'model',
    type: 'string',
    label: 'Default Model',
    description: 'Claude model to use by default (e.g. "claude-sonnet-4-6")',
    section: 'model',
  },
  {
    key: 'availableModels',
    type: 'string[]',
    label: 'Available Models',
    description: 'Restrict which models can be selected',
    section: 'model',
  },
  {
    key: 'effortLevel',
    type: 'enum',
    label: 'Effort Level',
    description: 'Thinking effort for Claude responses',
    section: 'model',
    enumValues: ['low', 'medium', 'high'],
  },
  {
    key: 'alwaysThinkingEnabled',
    type: 'boolean',
    label: 'Always Enable Thinking',
    description: 'Enable extended thinking for all responses',
    section: 'model',
    defaultValue: false,
  },
  {
    key: 'fastModePerSessionOptIn',
    type: 'boolean',
    label: 'Fast Mode Per-Session Opt-In',
    description: 'Allow toggling fast mode within sessions',
    section: 'model',
    defaultValue: false,
  },

  // ── Hooks ─────────────────────────────────────────────────────────────
  {
    key: 'hooks',
    type: 'hooks',
    label: 'Lifecycle Hooks',
    description:
      'Commands that run at lifecycle events (PreToolUse, PostToolUse, SessionStart, SessionEnd)',
    section: 'hooks',
    defaultValue: {},
  },
  {
    key: 'disableAllHooks',
    type: 'boolean',
    label: 'Disable All Hooks',
    description: 'Turn off all hook execution globally',
    section: 'hooks',
    defaultValue: false,
  },
  {
    key: 'allowManagedHooksOnly',
    type: 'boolean',
    label: 'Managed Hooks Only',
    description: 'Only allow hooks from managed settings',
    section: 'hooks',
    defaultValue: false,
  },

  // ── Plugins ───────────────────────────────────────────────────────────
  {
    key: 'enabledPlugins',
    type: 'object',
    label: 'Enabled Plugins',
    description: 'Active plugins from the marketplace (name@marketplace: true/false)',
    section: 'plugins',
    defaultValue: {},
  },
  {
    key: 'extraKnownMarketplaces',
    type: 'object',
    label: 'Extra Marketplaces',
    description: 'Custom plugin marketplace sources',
    section: 'plugins',
    defaultValue: {},
  },

  // ── Environment ───────────────────────────────────────────────────────
  {
    key: 'env',
    type: 'object',
    label: 'Environment Variables',
    description: 'Environment variables set for Claude Code sessions',
    section: 'environment',
    defaultValue: {},
  },

  // ── Advanced ──────────────────────────────────────────────────────────
  {
    key: 'outputStyle',
    type: 'string',
    label: 'Output Style',
    description: 'Response formatting style (e.g. "Explanatory")',
    section: 'advanced',
  },
  {
    key: 'respectGitignore',
    type: 'boolean',
    label: 'Respect .gitignore',
    description: 'Honor .gitignore patterns in file operations',
    section: 'advanced',
    defaultValue: true,
  },
  {
    key: 'plansDirectory',
    type: 'string',
    label: 'Plans Directory',
    description: 'Custom directory for implementation plans',
    section: 'advanced',
  },
  {
    key: 'autoUpdatesChannel',
    type: 'enum',
    label: 'Auto-Updates Channel',
    description: 'Update channel for Claude Code',
    section: 'advanced',
    enumValues: ['stable', 'latest'],
    defaultValue: 'stable',
  },
  {
    key: 'showTurnDuration',
    type: 'boolean',
    label: 'Show Turn Duration',
    description: 'Display timing information for each turn',
    section: 'advanced',
    defaultValue: false,
  },
  {
    key: 'cleanupPeriodDays',
    type: 'string',
    label: 'Cleanup Period (Days)',
    description: 'Number of days before old sessions are cleaned up',
    section: 'advanced',
  },
  {
    key: 'apiKeyHelper',
    type: 'string',
    label: 'API Key Helper',
    description: 'Script to provide authentication (e.g. "~/.claude/auth.sh")',
    section: 'advanced',
  },
  {
    key: 'sandbox',
    type: 'object',
    label: 'Sandbox Configuration',
    description: 'Execution sandbox settings for Claude Code',
    section: 'advanced',
    defaultValue: {},
  },
  {
    key: 'attribution',
    type: 'object',
    label: 'Attribution',
    description: 'Git/PR attribution configuration',
    section: 'advanced',
    defaultValue: {},
  },
];

/** Look up a setting definition by its dot-path key */
export function getSettingDefinition(key: string): ClaudeSettingDefinition | undefined {
  return CLAUDE_SETTINGS_SCHEMA.find((s) => s.key === key);
}

/** Get all settings in a given section */
export function getSettingsBySection(section: ClaudeSettingSection): ClaudeSettingDefinition[] {
  return CLAUDE_SETTINGS_SCHEMA.filter((s) => s.section === section);
}

/** Validate a value against a setting's type constraints. Returns error message or null. */
export function validateSettingValue(key: string, value: unknown): string | null {
  const def = getSettingDefinition(key);
  if (!def) return null; // Unknown keys pass validation (handled separately)

  switch (def.type) {
    case 'boolean':
      if (typeof value !== 'boolean') return `Expected boolean, got ${typeof value}`;
      break;
    case 'string':
      if (typeof value !== 'string') return `Expected string, got ${typeof value}`;
      break;
    case 'enum':
      if (!def.enumValues?.includes(value as string)) {
        const options = def.enumValues?.join(', ') ?? '';
        return `Expected one of: ${options}. Got: "${String(value)}"`;
      }
      break;
    case 'string[]':
      if (!Array.isArray(value)) return `Expected array, got ${typeof value}`;
      for (const item of value) {
        if (typeof item !== 'string') return `Array items must be strings, got ${typeof item}`;
      }
      break;
    case 'object':
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return `Expected object, got ${Array.isArray(value) ? 'array' : typeof value}`;
      }
      break;
    case 'hooks':
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return `Expected hooks object, got ${Array.isArray(value) ? 'array' : typeof value}`;
      }
      break;
  }

  return null;
}
