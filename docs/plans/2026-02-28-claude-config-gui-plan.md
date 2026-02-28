# Claude Code Settings GUI — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a form-based GUI for managing Claude Code settings with merged-view source attribution, version display, and deprecation detection.

**Architecture:** New `ClaudeConfigManager` service in main process reads/writes Claude Code's own settings files (`~/.claude/settings.json`, `.claude/settings.json`, etc.). New IPC handlers expose this to the renderer via a `claudeConfig` API namespace. A new `claudeConfigSlice` Zustand slice manages state. UI is a new "Claude Config" section in the existing Settings tab, plus config badges on dashboard project cards.

**Tech Stack:** TypeScript, Electron IPC, Zustand, React, Tailwind CSS, Vitest

---

## Task 1: Shared Types & Schema Definition

**Files:**
- Create: `src/shared/types/claudeConfig.ts`
- Create: `src/shared/claudeConfigSchema.ts`
- Test: `test/shared/utils/claudeConfigSchema.test.ts`

**Step 1: Write the failing test for schema validation**

```typescript
// test/shared/utils/claudeConfigSchema.test.ts
import { describe, expect, it } from 'vitest';

import {
  CLAUDE_SETTINGS_SCHEMA,
  getSettingDefinition,
  getSettingsBySection,
  validateSettingValue,
} from '@shared/claudeConfigSchema';

describe('claudeConfigSchema', () => {
  describe('CLAUDE_SETTINGS_SCHEMA', () => {
    it('contains definitions for known settings', () => {
      expect(CLAUDE_SETTINGS_SCHEMA.length).toBeGreaterThan(0);
      const keys = CLAUDE_SETTINGS_SCHEMA.map((s) => s.key);
      expect(keys).toContain('permissions.defaultMode');
      expect(keys).toContain('model');
      expect(keys).toContain('hooks');
    });
  });

  describe('getSettingDefinition', () => {
    it('returns definition for known key', () => {
      const def = getSettingDefinition('permissions.defaultMode');
      expect(def).toBeDefined();
      expect(def!.type).toBe('enum');
      expect(def!.section).toBe('permissions');
    });

    it('returns undefined for unknown key', () => {
      expect(getSettingDefinition('nonexistent.key')).toBeUndefined();
    });
  });

  describe('getSettingsBySection', () => {
    it('returns settings grouped by section', () => {
      const permissions = getSettingsBySection('permissions');
      expect(permissions.length).toBeGreaterThan(0);
      permissions.forEach((s) => expect(s.section).toBe('permissions'));
    });
  });

  describe('validateSettingValue', () => {
    it('validates enum values', () => {
      const result = validateSettingValue('permissions.defaultMode', 'default');
      expect(result).toBeNull();
    });

    it('rejects invalid enum values', () => {
      const result = validateSettingValue('permissions.defaultMode', 'invalid');
      expect(result).not.toBeNull();
    });

    it('validates boolean values', () => {
      expect(validateSettingValue('alwaysThinkingEnabled', true)).toBeNull();
      expect(validateSettingValue('alwaysThinkingEnabled', 'yes')).not.toBeNull();
    });

    it('validates string array values', () => {
      expect(validateSettingValue('permissions.allow', ['Bash(git:*)'])).toBeNull();
      expect(validateSettingValue('permissions.allow', 'not-array')).not.toBeNull();
    });
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run test/shared/utils/claudeConfigSchema.test.ts`
Expected: FAIL — modules don't exist

**Step 3: Create the types file**

```typescript
// src/shared/types/claudeConfig.ts

/** Source level of a Claude Code setting */
export type ClaudeConfigLevel = 'managed' | 'user' | 'project' | 'local' | 'default';

/** A setting's effective value with its source */
export interface ResolvedSetting {
  key: string;
  value: unknown;
  level: ClaudeConfigLevel;
  /** Values from other levels (lower priority), for display */
  overrides?: Array<{ level: ClaudeConfigLevel; value: unknown }>;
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
```

**Step 4: Create the schema file**

```typescript
// src/shared/claudeConfigSchema.ts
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
    description: 'Commands that run at lifecycle events (PreToolUse, PostToolUse, SessionStart, SessionEnd)',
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
        return `Expected one of: ${def.enumValues?.join(', ')}. Got: "${String(value)}"`;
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
```

**Step 5: Run tests to verify they pass**

Run: `pnpm vitest run test/shared/utils/claudeConfigSchema.test.ts`
Expected: PASS

**Step 6: Commit**

```bash
git add src/shared/types/claudeConfig.ts src/shared/claudeConfigSchema.ts test/shared/utils/claudeConfigSchema.test.ts
git commit -m "feat(claude-config): add shared types and settings schema"
```

---

## Task 2: ClaudeConfigManager Service

**Files:**
- Create: `src/main/services/infrastructure/ClaudeConfigManager.ts`
- Modify: `src/main/services/infrastructure/index.ts` — add export
- Test: `test/main/services/infrastructure/ClaudeConfigManager.test.ts`

**Step 1: Write failing tests**

```typescript
// test/main/services/infrastructure/ClaudeConfigManager.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClaudeConfigManager } from '@main/services/infrastructure/ClaudeConfigManager';

// Mock fs and child_process
vi.mock('node:fs', () => ({
  existsSync: vi.fn(),
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
  mkdirSync: vi.fn(),
}));
vi.mock('node:child_process', () => ({
  execSync: vi.fn(),
}));
vi.mock('node:os', () => ({
  homedir: vi.fn(() => '/mock-home'),
}));

import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

describe('ClaudeConfigManager', () => {
  let manager: ClaudeConfigManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = new ClaudeConfigManager();
  });

  describe('getVersion', () => {
    it('returns version when claude is on PATH', () => {
      vi.mocked(execSync).mockReturnValue(Buffer.from('1.0.34\n'));
      const result = manager.getVersion();
      expect(result).toEqual({ version: '1.0.34', path: 'claude' });
    });

    it('returns null when claude is not found', () => {
      vi.mocked(execSync).mockImplementation(() => {
        throw new Error('command not found');
      });
      const result = manager.getVersion();
      expect(result).toBeNull();
    });

    it('caches version result', () => {
      vi.mocked(execSync).mockReturnValue(Buffer.from('1.0.34\n'));
      manager.getVersion();
      manager.getVersion();
      expect(execSync).toHaveBeenCalledTimes(1);
    });
  });

  describe('getGlobalConfig', () => {
    it('reads user and local settings files', () => {
      vi.mocked(existsSync).mockReturnValue(true);
      vi.mocked(readFileSync).mockReturnValue(
        JSON.stringify({ permissions: { defaultMode: 'default' } })
      );

      const config = manager.getGlobalConfig();
      expect(config.user.exists).toBe(true);
      expect(config.user.data).toHaveProperty('permissions');
    });

    it('handles missing files gracefully', () => {
      vi.mocked(existsSync).mockReturnValue(false);

      const config = manager.getGlobalConfig();
      expect(config.user.exists).toBe(false);
      expect(config.user.data).toEqual({});
    });
  });

  describe('getProjectConfig', () => {
    it('reads project settings file', () => {
      vi.mocked(existsSync).mockImplementation((p) =>
        String(p).includes('.claude/settings.json')
      );
      vi.mocked(readFileSync).mockReturnValue(
        JSON.stringify({ hooks: { PreToolUse: [] } })
      );

      const config = manager.getProjectConfig('/some/project');
      expect(config).not.toBeNull();
      expect(config!.project.data).toHaveProperty('hooks');
    });

    it('returns null when project has no settings', () => {
      vi.mocked(existsSync).mockReturnValue(false);

      const config = manager.getProjectConfig('/some/project');
      expect(config).toBeNull();
    });
  });

  describe('updateGlobalConfig', () => {
    it('writes to user settings file', () => {
      vi.mocked(existsSync).mockReturnValue(true);
      vi.mocked(readFileSync).mockReturnValue(
        JSON.stringify({ permissions: { defaultMode: 'default' } })
      );

      manager.updateGlobalConfig('user', ['permissions', 'defaultMode'], 'plan');

      expect(writeFileSync).toHaveBeenCalled();
      const written = JSON.parse(vi.mocked(writeFileSync).mock.calls[0][1] as string);
      expect(written.permissions.defaultMode).toBe('plan');
    });

    it('writes to local settings file', () => {
      vi.mocked(existsSync).mockReturnValue(false);

      manager.updateGlobalConfig('local', ['model'], 'claude-opus-4-6');

      expect(writeFileSync).toHaveBeenCalled();
      const written = JSON.parse(vi.mocked(writeFileSync).mock.calls[0][1] as string);
      expect(written.model).toBe('claude-opus-4-6');
    });
  });

  describe('hasProjectSettings', () => {
    it('batch checks project settings existence', () => {
      vi.mocked(existsSync).mockImplementation((p) =>
        String(p) === '/proj-a/.claude/settings.json'
      );

      const result = manager.hasProjectSettings(['/proj-a', '/proj-b']);
      expect(result).toEqual({ '/proj-a': true, '/proj-b': false });
    });
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run test/main/services/infrastructure/ClaudeConfigManager.test.ts`
Expected: FAIL — module doesn't exist

**Step 3: Implement ClaudeConfigManager**

```typescript
// src/main/services/infrastructure/ClaudeConfigManager.ts
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

import { createLogger } from '@shared/utils/logger';

import type {
  ClaudeConfigLevel,
  ClaudeGlobalConfig,
  ClaudeProjectConfig,
  ClaudeSettingsFile,
  ClaudeVersionInfo,
  ResolvedSetting,
} from '@shared/types/claudeConfig';

const logger = createLogger('ClaudeConfigManager');

/**
 * Manages reading/writing Claude Code's own settings files.
 * Separate from the app's ConfigManager which handles claude-devtools config.
 */
export class ClaudeConfigManager {
  private versionCache: ClaudeVersionInfo | null | undefined = undefined;

  private get claudeDir(): string {
    return path.join(homedir(), '.claude');
  }

  /** Detect Claude Code version by running `claude --version` */
  getVersion(): ClaudeVersionInfo | null {
    if (this.versionCache !== undefined) return this.versionCache;

    try {
      const output = execSync('claude --version', {
        timeout: 5000,
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const version = String(output).trim();
      this.versionCache = { version, path: 'claude' };
    } catch {
      logger.warn('Claude Code not found on PATH');
      this.versionCache = null;
    }

    return this.versionCache;
  }

  /** Clear cached version (for re-detection) */
  clearVersionCache(): void {
    this.versionCache = undefined;
  }

  /** Read global config: user + local + managed settings */
  getGlobalConfig(): ClaudeGlobalConfig {
    const user = this.readSettingsFile(
      path.join(this.claudeDir, 'settings.json'),
      'user'
    );
    const local = this.readSettingsFile(
      path.join(this.claudeDir, 'settings.local.json'),
      'local'
    );
    const managed = this.readSettingsFile(
      path.join(this.claudeDir, 'managed-settings.json'),
      'managed'
    );

    // Merge: managed > local > user (higher priority overwrites)
    const merged = { ...user.data, ...local.data, ...managed.data };
    const resolved = this.resolveSettings([user, local, managed]);

    return { user, local, managed, merged, resolved };
  }

  /** Read project-level settings, returns null if no settings file exists */
  getProjectConfig(projectPath: string): ClaudeProjectConfig | null {
    const settingsPath = path.join(projectPath, '.claude', 'settings.json');
    if (!existsSync(settingsPath)) return null;

    const project = this.readSettingsFile(settingsPath, 'project');
    const inherited = this.getGlobalConfig();

    return { project, inherited };
  }

  /** Update a setting in a global-level file (user or local) */
  updateGlobalConfig(level: 'user' | 'local', keyPath: string[], value: unknown): ClaudeGlobalConfig {
    const filePath =
      level === 'user'
        ? path.join(this.claudeDir, 'settings.json')
        : path.join(this.claudeDir, 'settings.local.json');

    this.writeSettingToFile(filePath, keyPath, value);
    return this.getGlobalConfig();
  }

  /** Update a setting in a project settings file */
  updateProjectConfig(projectPath: string, keyPath: string[], value: unknown): ClaudeProjectConfig | null {
    const filePath = path.join(projectPath, '.claude', 'settings.json');
    this.writeSettingToFile(filePath, keyPath, value);
    return this.getProjectConfig(projectPath);
  }

  /** Batch check which projects have .claude/settings.json */
  hasProjectSettings(projectPaths: string[]): Record<string, boolean> {
    const result: Record<string, boolean> = {};
    for (const p of projectPaths) {
      result[p] = existsSync(path.join(p, '.claude', 'settings.json'));
    }
    return result;
  }

  // ── Private helpers ─────────────────────────────────────────────────

  private readSettingsFile(filePath: string, level: ClaudeConfigLevel): ClaudeSettingsFile {
    const exists = existsSync(filePath);
    let data: Record<string, unknown> = {};

    if (exists) {
      try {
        const raw = readFileSync(filePath, 'utf-8');
        data = JSON.parse(raw) as Record<string, unknown>;
      } catch (e) {
        logger.error(`Failed to parse ${filePath}:`, e);
      }
    }

    return { level, path: filePath, data, exists };
  }

  private writeSettingToFile(filePath: string, keyPath: string[], value: unknown): void {
    // Read existing or start fresh
    let data: Record<string, unknown> = {};
    if (existsSync(filePath)) {
      try {
        data = JSON.parse(readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
      } catch {
        data = {};
      }
    }

    // Navigate to parent and set value
    let current: Record<string, unknown> = data;
    for (let i = 0; i < keyPath.length - 1; i++) {
      const key = keyPath[i];
      if (typeof current[key] !== 'object' || current[key] === null) {
        current[key] = {};
      }
      current = current[key] as Record<string, unknown>;
    }
    current[keyPath[keyPath.length - 1]] = value;

    // Ensure directory exists and write
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  }

  /** Build resolved settings showing each key's source level */
  private resolveSettings(files: ClaudeSettingsFile[]): ResolvedSetting[] {
    const allKeys = new Set<string>();
    for (const file of files) {
      this.collectKeys(file.data, '', allKeys);
    }

    const resolved: ResolvedSetting[] = [];
    // Process in priority order: managed > local > user
    const priorityOrder: ClaudeConfigLevel[] = ['managed', 'local', 'user'];
    const fileByLevel = new Map(files.map((f) => [f.level, f]));

    for (const key of allKeys) {
      let winningLevel: ClaudeConfigLevel = 'default';
      let winningValue: unknown = undefined;
      const overrides: Array<{ level: ClaudeConfigLevel; value: unknown }> = [];

      for (const level of priorityOrder) {
        const file = fileByLevel.get(level);
        if (!file) continue;
        const val = this.getNestedValue(file.data, key);
        if (val !== undefined) {
          if (winningValue === undefined) {
            winningValue = val;
            winningLevel = level;
          } else {
            overrides.push({ level, value: val });
          }
        }
      }

      if (winningValue !== undefined) {
        resolved.push({ key, value: winningValue, level: winningLevel, overrides });
      }
    }

    return resolved;
  }

  private collectKeys(obj: Record<string, unknown>, prefix: string, keys: Set<string>): void {
    for (const [k, v] of Object.entries(obj)) {
      const fullKey = prefix ? `${prefix}.${k}` : k;
      keys.add(fullKey);
      // Don't recurse into arrays or deeply nested objects that are values
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        this.collectKeys(v as Record<string, unknown>, fullKey, keys);
      }
    }
  }

  private getNestedValue(obj: Record<string, unknown>, dotPath: string): unknown {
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
}
```

**Step 4: Add export to infrastructure barrel**

Add to `src/main/services/infrastructure/index.ts`:
```typescript
export * from './ClaudeConfigManager';
```

**Step 5: Run tests**

Run: `pnpm vitest run test/main/services/infrastructure/ClaudeConfigManager.test.ts`
Expected: PASS

**Step 6: Commit**

```bash
git add src/main/services/infrastructure/ClaudeConfigManager.ts src/main/services/infrastructure/index.ts test/main/services/infrastructure/ClaudeConfigManager.test.ts
git commit -m "feat(claude-config): add ClaudeConfigManager service"
```

---

## Task 3: Validation Service

**Files:**
- Create: `src/shared/utils/claudeConfigValidator.ts`
- Test: `test/shared/utils/claudeConfigValidator.test.ts`

**Step 1: Write failing test**

```typescript
// test/shared/utils/claudeConfigValidator.test.ts
import { describe, expect, it } from 'vitest';

import { validateClaudeConfig } from '@shared/utils/claudeConfigValidator';
import type { ClaudeConfigLevel } from '@shared/types/claudeConfig';

describe('claudeConfigValidator', () => {
  const level: ClaudeConfigLevel = 'user';
  const sourcePath = '~/.claude/settings.json';

  it('reports unknown top-level keys', () => {
    const results = validateClaudeConfig(
      { totallyFakeKey: true },
      level,
      sourcePath
    );
    const unknown = results.filter((r) => r.category === 'unknown');
    expect(unknown.length).toBeGreaterThan(0);
    expect(unknown[0].key).toBe('totallyFakeKey');
  });

  it('reports type mismatches', () => {
    const results = validateClaudeConfig(
      { alwaysThinkingEnabled: 'yes' },
      level,
      sourcePath
    );
    const mismatches = results.filter((r) => r.category === 'type-mismatch');
    expect(mismatches.length).toBe(1);
  });

  it('reports invalid enum values', () => {
    const results = validateClaudeConfig(
      { permissions: { defaultMode: 'supermode' } },
      level,
      sourcePath
    );
    const invalid = results.filter((r) => r.category === 'invalid');
    expect(invalid.length).toBe(1);
  });

  it('returns empty array for valid config', () => {
    const results = validateClaudeConfig(
      { permissions: { defaultMode: 'default', allow: [] } },
      level,
      sourcePath
    );
    expect(results).toEqual([]);
  });

  it('reports deprecated settings with fix suggestions', () => {
    const results = validateClaudeConfig(
      { deprecatedTestKey: true },
      level,
      sourcePath,
      [{ key: 'deprecatedTestKey', deprecatedIn: '1.0.0', replacedBy: 'newKey' }]
    );
    const deprecated = results.filter((r) => r.category === 'deprecated');
    expect(deprecated.length).toBe(1);
    expect(deprecated[0].fix?.action).toBe('rename');
    expect(deprecated[0].fix?.target).toBe('newKey');
  });
});
```

**Step 2: Run test to verify failure**

Run: `pnpm vitest run test/shared/utils/claudeConfigValidator.test.ts`
Expected: FAIL

**Step 3: Implement validator**

```typescript
// src/shared/utils/claudeConfigValidator.ts
import { CLAUDE_SETTINGS_SCHEMA, getSettingDefinition, validateSettingValue } from '../claudeConfigSchema';

import type { ClaudeConfigLevel, ClaudeConfigValidationResult } from '../types/claudeConfig';

interface DeprecationEntry {
  key: string;
  deprecatedIn: string;
  replacedBy?: string;
}

/**
 * Validate a Claude Code settings object.
 * Returns an array of validation issues found.
 */
export function validateClaudeConfig(
  data: Record<string, unknown>,
  level: ClaudeConfigLevel,
  sourcePath: string,
  deprecations: DeprecationEntry[] = []
): ClaudeConfigValidationResult[] {
  const results: ClaudeConfigValidationResult[] = [];
  const knownTopKeys = new Set(CLAUDE_SETTINGS_SCHEMA.map((s) => s.key.split('.')[0]));

  // Check deprecations
  for (const dep of deprecations) {
    if (getNestedValue(data, dep.key) !== undefined) {
      results.push({
        level: 'warning',
        key: dep.key,
        message: `Deprecated since ${dep.deprecatedIn}${dep.replacedBy ? `. Use "${dep.replacedBy}" instead` : ''}`,
        category: 'deprecated',
        fix: dep.replacedBy
          ? { action: 'rename', target: dep.replacedBy }
          : { action: 'remove' },
        sourceLevel: level,
        sourcePath,
      });
    }
  }

  // Walk the data and validate known keys
  validateObject(data, '', results, knownTopKeys, level, sourcePath);

  return results;
}

function validateObject(
  obj: Record<string, unknown>,
  prefix: string,
  results: ClaudeConfigValidationResult[],
  knownTopKeys: Set<string>,
  level: ClaudeConfigLevel,
  sourcePath: string
): void {
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    const topKey = fullKey.split('.')[0];

    // Check if top-level key is known
    if (!prefix && !knownTopKeys.has(key)) {
      // Also check if the full key itself is in the schema (e.g. "model" is top-level)
      const def = getSettingDefinition(key);
      if (!def) {
        results.push({
          level: 'info',
          key: fullKey,
          message: 'Unrecognized setting — may be from a newer Claude Code version',
          category: 'unknown',
          sourceLevel: level,
          sourcePath,
        });
        continue;
      }
    }

    // Check value type against schema
    const def = getSettingDefinition(fullKey);
    if (def) {
      const error = validateSettingValue(fullKey, value);
      if (error) {
        results.push({
          level: 'error',
          key: fullKey,
          message: error,
          category: def.enumValues ? 'invalid' : 'type-mismatch',
          sourceLevel: level,
          sourcePath,
        });
      }
    }

    // Recurse into nested objects (but not arrays or known leaf-values like hooks)
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const leafDef = getSettingDefinition(fullKey);
      if (!leafDef || (leafDef.type !== 'object' && leafDef.type !== 'hooks')) {
        validateObject(value as Record<string, unknown>, fullKey, results, knownTopKeys, level, sourcePath);
      }
    }
  }
}

function getNestedValue(obj: Record<string, unknown>, dotPath: string): unknown {
  const parts = dotPath.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}
```

**Step 4: Run tests**

Run: `pnpm vitest run test/shared/utils/claudeConfigValidator.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/shared/utils/claudeConfigValidator.ts test/shared/utils/claudeConfigValidator.test.ts
git commit -m "feat(claude-config): add settings validation with deprecation detection"
```

---

## Task 4: IPC Channels, Handlers & Preload Bridge

**Files:**
- Modify: `src/preload/constants/ipcChannels.ts` — add claude-config channels
- Create: `src/main/ipc/claudeConfig.ts` — IPC handlers
- Modify: `src/main/ipc/handlers.ts` — register new handlers
- Modify: `src/shared/types/api.ts` — add ClaudeConfigAPI interface
- Modify: `src/preload/index.ts` — expose claudeConfig API
- Test: `test/main/ipc/claudeConfig.test.ts`

**Step 1: Add IPC channel constants**

Append to `src/preload/constants/ipcChannels.ts`:

```typescript
// =============================================================================
// Claude Config API Channels (Claude Code's own settings)
// =============================================================================

/** Get Claude Code version info */
export const CLAUDE_CONFIG_GET_VERSION = 'claude-config:get-version';

/** Get global Claude Code config (user + local + managed) */
export const CLAUDE_CONFIG_GET_GLOBAL = 'claude-config:get-global';

/** Get project-level Claude Code config */
export const CLAUDE_CONFIG_GET_PROJECT = 'claude-config:get-project';

/** Update a global Claude Code setting */
export const CLAUDE_CONFIG_UPDATE_GLOBAL = 'claude-config:update-global';

/** Update a project-level Claude Code setting */
export const CLAUDE_CONFIG_UPDATE_PROJECT = 'claude-config:update-project';

/** Validate Claude Code settings */
export const CLAUDE_CONFIG_VALIDATE = 'claude-config:validate';

/** Batch check which projects have .claude/settings.json */
export const CLAUDE_CONFIG_HAS_SETTINGS = 'claude-config:has-settings';
```

**Step 2: Add ClaudeConfigAPI to shared types**

Add to `src/shared/types/api.ts` (before the `ElectronAPI` interface):

```typescript
// =============================================================================
// Claude Config API (Claude Code's own settings management)
// =============================================================================

import type {
  ClaudeConfigValidationResult,
  ClaudeGlobalConfig,
  ClaudeProjectConfig,
  ClaudeVersionInfo,
} from './claudeConfig';

export interface ClaudeConfigAPI {
  getVersion: () => Promise<ClaudeVersionInfo | null>;
  getGlobal: () => Promise<ClaudeGlobalConfig>;
  getProject: (projectPath: string) => Promise<ClaudeProjectConfig | null>;
  updateGlobal: (level: 'user' | 'local', keyPath: string[], value: unknown) => Promise<ClaudeGlobalConfig>;
  updateProject: (projectPath: string, keyPath: string[], value: unknown) => Promise<ClaudeProjectConfig | null>;
  validate: (data: Record<string, unknown>, level: string, sourcePath: string) => Promise<ClaudeConfigValidationResult[]>;
  hasSettings: (projectPaths: string[]) => Promise<Record<string, boolean>>;
}
```

And add to the `ElectronAPI` interface:

```typescript
  // Claude Config API (Claude Code's own settings)
  claudeConfig: ClaudeConfigAPI;
```

**Step 3: Write the IPC handler**

```typescript
// src/main/ipc/claudeConfig.ts
import { createLogger } from '@shared/utils/logger';
import { validateClaudeConfig } from '@shared/utils/claudeConfigValidator';

import { ClaudeConfigManager } from '../services/infrastructure/ClaudeConfigManager';
import {
  CLAUDE_CONFIG_GET_GLOBAL,
  CLAUDE_CONFIG_GET_PROJECT,
  CLAUDE_CONFIG_GET_VERSION,
  CLAUDE_CONFIG_HAS_SETTINGS,
  CLAUDE_CONFIG_UPDATE_GLOBAL,
  CLAUDE_CONFIG_UPDATE_PROJECT,
  CLAUDE_CONFIG_VALIDATE,
} from '@preload/constants/ipcChannels';

import type { ClaudeConfigLevel } from '@shared/types/claudeConfig';
import type { IpcMain } from 'electron';

const logger = createLogger('IPC:claudeConfig');

let manager: ClaudeConfigManager;

export function initializeClaudeConfigHandlers(): void {
  manager = new ClaudeConfigManager();
}

export function registerClaudeConfigHandlers(ipc: IpcMain): void {
  ipc.handle(CLAUDE_CONFIG_GET_VERSION, () => {
    try {
      return { success: true, data: manager.getVersion() };
    } catch (error) {
      logger.error('Failed to get Claude version:', error);
      return { success: false, error: String(error) };
    }
  });

  ipc.handle(CLAUDE_CONFIG_GET_GLOBAL, () => {
    try {
      return { success: true, data: manager.getGlobalConfig() };
    } catch (error) {
      logger.error('Failed to get global config:', error);
      return { success: false, error: String(error) };
    }
  });

  ipc.handle(CLAUDE_CONFIG_GET_PROJECT, (_event, projectPath: string) => {
    try {
      return { success: true, data: manager.getProjectConfig(projectPath) };
    } catch (error) {
      logger.error('Failed to get project config:', error);
      return { success: false, error: String(error) };
    }
  });

  ipc.handle(
    CLAUDE_CONFIG_UPDATE_GLOBAL,
    (_event, level: 'user' | 'local', keyPath: string[], value: unknown) => {
      try {
        return { success: true, data: manager.updateGlobalConfig(level, keyPath, value) };
      } catch (error) {
        logger.error('Failed to update global config:', error);
        return { success: false, error: String(error) };
      }
    }
  );

  ipc.handle(
    CLAUDE_CONFIG_UPDATE_PROJECT,
    (_event, projectPath: string, keyPath: string[], value: unknown) => {
      try {
        return { success: true, data: manager.updateProjectConfig(projectPath, keyPath, value) };
      } catch (error) {
        logger.error('Failed to update project config:', error);
        return { success: false, error: String(error) };
      }
    }
  );

  ipc.handle(
    CLAUDE_CONFIG_VALIDATE,
    (_event, data: Record<string, unknown>, level: string, sourcePath: string) => {
      try {
        const results = validateClaudeConfig(data, level as ClaudeConfigLevel, sourcePath);
        return { success: true, data: results };
      } catch (error) {
        logger.error('Failed to validate config:', error);
        return { success: false, error: String(error) };
      }
    }
  );

  ipc.handle(CLAUDE_CONFIG_HAS_SETTINGS, (_event, projectPaths: string[]) => {
    try {
      return { success: true, data: manager.hasProjectSettings(projectPaths) };
    } catch (error) {
      logger.error('Failed to check project settings:', error);
      return { success: false, error: String(error) };
    }
  });
}

export function removeClaudeConfigHandlers(ipc: IpcMain): void {
  ipc.removeHandler(CLAUDE_CONFIG_GET_VERSION);
  ipc.removeHandler(CLAUDE_CONFIG_GET_GLOBAL);
  ipc.removeHandler(CLAUDE_CONFIG_GET_PROJECT);
  ipc.removeHandler(CLAUDE_CONFIG_UPDATE_GLOBAL);
  ipc.removeHandler(CLAUDE_CONFIG_UPDATE_PROJECT);
  ipc.removeHandler(CLAUDE_CONFIG_VALIDATE);
  ipc.removeHandler(CLAUDE_CONFIG_HAS_SETTINGS);
}
```

**Step 4: Register in handlers.ts**

Add imports and calls to `src/main/ipc/handlers.ts`:

Import:
```typescript
import {
  initializeClaudeConfigHandlers,
  registerClaudeConfigHandlers,
  removeClaudeConfigHandlers,
} from './claudeConfig';
```

In `initializeIpcHandlers()`, add:
```typescript
  initializeClaudeConfigHandlers();
```

In register section, add:
```typescript
  registerClaudeConfigHandlers(ipcMain);
```

In `removeIpcHandlers()`, add:
```typescript
  removeClaudeConfigHandlers(ipcMain);
```

**Step 5: Add to preload bridge**

Add to `src/preload/index.ts` inside the `electronAPI` object, using the `invokeIpcWithResult` pattern:

```typescript
  // Claude Config API (Claude Code's own settings)
  claudeConfig: {
    getVersion: () => invokeIpcWithResult(CLAUDE_CONFIG_GET_VERSION),
    getGlobal: () => invokeIpcWithResult(CLAUDE_CONFIG_GET_GLOBAL),
    getProject: (projectPath: string) =>
      invokeIpcWithResult(CLAUDE_CONFIG_GET_PROJECT, projectPath),
    updateGlobal: (level: 'user' | 'local', keyPath: string[], value: unknown) =>
      invokeIpcWithResult(CLAUDE_CONFIG_UPDATE_GLOBAL, level, keyPath, value),
    updateProject: (projectPath: string, keyPath: string[], value: unknown) =>
      invokeIpcWithResult(CLAUDE_CONFIG_UPDATE_PROJECT, projectPath, keyPath, value),
    validate: (data: Record<string, unknown>, level: string, sourcePath: string) =>
      invokeIpcWithResult(CLAUDE_CONFIG_VALIDATE, data, level, sourcePath),
    hasSettings: (projectPaths: string[]) =>
      invokeIpcWithResult(CLAUDE_CONFIG_HAS_SETTINGS, projectPaths),
  },
```

Also import the new channel constants at the top.

**Step 6: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS (no type errors)

**Step 7: Commit**

```bash
git add src/preload/constants/ipcChannels.ts src/main/ipc/claudeConfig.ts src/main/ipc/handlers.ts src/shared/types/api.ts src/preload/index.ts
git commit -m "feat(claude-config): add IPC handlers and preload bridge"
```

---

## Task 5: Zustand Store Slice

**Files:**
- Create: `src/renderer/store/slices/claudeConfigSlice.ts`
- Modify: `src/renderer/store/types.ts` — add to AppState
- Modify: `src/renderer/store/index.ts` — compose slice
- Test: `test/renderer/store/claudeConfigSlice.test.ts`

**Step 1: Write failing test**

```typescript
// test/renderer/store/claudeConfigSlice.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock the API
vi.mock('@renderer/api', () => ({
  api: {
    claudeConfig: {
      getVersion: vi.fn(),
      getGlobal: vi.fn(),
      getProject: vi.fn(),
      updateGlobal: vi.fn(),
      updateProject: vi.fn(),
      validate: vi.fn(),
      hasSettings: vi.fn(),
    },
  },
}));

import { api } from '@renderer/api';
import { useStore } from '@renderer/store';

describe('claudeConfigSlice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStore.setState({
      claudeVersion: null,
      claudeGlobalConfig: null,
      claudeProjectConfigs: {},
      claudeValidationResults: [],
      claudeConfigLoading: false,
      claudeConfigError: null,
      projectHasSettings: {},
    });
  });

  describe('fetchClaudeVersion', () => {
    it('fetches and stores version info', async () => {
      vi.mocked(api.claudeConfig.getVersion).mockResolvedValue({
        version: '1.0.34',
        path: 'claude',
      });

      await useStore.getState().fetchClaudeVersion();

      expect(useStore.getState().claudeVersion).toEqual({
        version: '1.0.34',
        path: 'claude',
      });
    });

    it('handles null version (not installed)', async () => {
      vi.mocked(api.claudeConfig.getVersion).mockResolvedValue(null);

      await useStore.getState().fetchClaudeVersion();

      expect(useStore.getState().claudeVersion).toBeNull();
    });
  });

  describe('fetchClaudeGlobalConfig', () => {
    it('fetches and stores global config', async () => {
      const mockConfig = {
        user: { level: 'user', path: '~/.claude/settings.json', data: {}, exists: true },
        local: { level: 'local', path: '~/.claude/settings.local.json', data: {}, exists: false },
        managed: { level: 'managed', path: '~/.claude/managed-settings.json', data: {}, exists: false },
        merged: {},
        resolved: [],
      };
      vi.mocked(api.claudeConfig.getGlobal).mockResolvedValue(mockConfig);

      await useStore.getState().fetchClaudeGlobalConfig();

      expect(useStore.getState().claudeGlobalConfig).toEqual(mockConfig);
      expect(useStore.getState().claudeConfigLoading).toBe(false);
    });
  });

  describe('checkProjectHasSettings', () => {
    it('batch checks and stores results', async () => {
      vi.mocked(api.claudeConfig.hasSettings).mockResolvedValue({
        '/proj-a': true,
        '/proj-b': false,
      });

      await useStore.getState().checkProjectHasSettings(['/proj-a', '/proj-b']);

      expect(useStore.getState().projectHasSettings).toEqual({
        '/proj-a': true,
        '/proj-b': false,
      });
    });
  });
});
```

**Step 2: Run test to verify failure**

Run: `pnpm vitest run test/renderer/store/claudeConfigSlice.test.ts`
Expected: FAIL

**Step 3: Implement the slice**

```typescript
// src/renderer/store/slices/claudeConfigSlice.ts
import { api } from '@renderer/api';
import { createLogger } from '@shared/utils/logger';

import type { AppState } from '../types';
import type {
  ClaudeConfigValidationResult,
  ClaudeGlobalConfig,
  ClaudeProjectConfig,
  ClaudeVersionInfo,
} from '@shared/types/claudeConfig';
import type { StateCreator } from 'zustand';

const logger = createLogger('Store:claudeConfig');

export interface ClaudeConfigSlice {
  // State
  claudeVersion: ClaudeVersionInfo | null;
  claudeGlobalConfig: ClaudeGlobalConfig | null;
  claudeProjectConfigs: Record<string, ClaudeProjectConfig>;
  claudeValidationResults: ClaudeConfigValidationResult[];
  claudeConfigLoading: boolean;
  claudeConfigError: string | null;
  projectHasSettings: Record<string, boolean>;

  // Actions
  fetchClaudeVersion: () => Promise<void>;
  fetchClaudeGlobalConfig: () => Promise<void>;
  fetchClaudeProjectConfig: (projectPath: string) => Promise<void>;
  updateClaudeGlobalSetting: (
    level: 'user' | 'local',
    keyPath: string[],
    value: unknown
  ) => Promise<void>;
  updateClaudeProjectSetting: (
    projectPath: string,
    keyPath: string[],
    value: unknown
  ) => Promise<void>;
  validateClaudeConfig: (
    data: Record<string, unknown>,
    level: string,
    sourcePath: string
  ) => Promise<void>;
  checkProjectHasSettings: (projectPaths: string[]) => Promise<void>;
}

export const createClaudeConfigSlice: StateCreator<AppState, [], [], ClaudeConfigSlice> = (
  set
) => ({
  // Initial state
  claudeVersion: null,
  claudeGlobalConfig: null,
  claudeProjectConfigs: {},
  claudeValidationResults: [],
  claudeConfigLoading: false,
  claudeConfigError: null,
  projectHasSettings: {},

  fetchClaudeVersion: async () => {
    try {
      const version = await api.claudeConfig.getVersion();
      set({ claudeVersion: version });
    } catch (error) {
      logger.error('Failed to fetch Claude version:', error);
    }
  },

  fetchClaudeGlobalConfig: async () => {
    set({ claudeConfigLoading: true, claudeConfigError: null });
    try {
      const config = await api.claudeConfig.getGlobal();
      set({ claudeGlobalConfig: config, claudeConfigLoading: false });
    } catch (error) {
      set({
        claudeConfigError: error instanceof Error ? error.message : 'Failed to fetch config',
        claudeConfigLoading: false,
      });
    }
  },

  fetchClaudeProjectConfig: async (projectPath: string) => {
    try {
      const config = await api.claudeConfig.getProject(projectPath);
      if (config) {
        set((state) => ({
          claudeProjectConfigs: {
            ...state.claudeProjectConfigs,
            [projectPath]: config,
          },
        }));
      }
    } catch (error) {
      logger.error('Failed to fetch project config:', error);
    }
  },

  updateClaudeGlobalSetting: async (level, keyPath, value) => {
    try {
      const updated = await api.claudeConfig.updateGlobal(level, keyPath, value);
      set({ claudeGlobalConfig: updated });
    } catch (error) {
      logger.error('Failed to update global setting:', error);
      set({
        claudeConfigError: error instanceof Error ? error.message : 'Failed to update setting',
      });
    }
  },

  updateClaudeProjectSetting: async (projectPath, keyPath, value) => {
    try {
      const updated = await api.claudeConfig.updateProject(projectPath, keyPath, value);
      if (updated) {
        set((state) => ({
          claudeProjectConfigs: {
            ...state.claudeProjectConfigs,
            [projectPath]: updated,
          },
        }));
      }
    } catch (error) {
      logger.error('Failed to update project setting:', error);
      set({
        claudeConfigError: error instanceof Error ? error.message : 'Failed to update setting',
      });
    }
  },

  validateClaudeConfig: async (data, level, sourcePath) => {
    try {
      const results = await api.claudeConfig.validate(data, level, sourcePath);
      set({ claudeValidationResults: results });
    } catch (error) {
      logger.error('Failed to validate config:', error);
    }
  },

  checkProjectHasSettings: async (projectPaths: string[]) => {
    try {
      const result = await api.claudeConfig.hasSettings(projectPaths);
      set((state) => ({
        projectHasSettings: { ...state.projectHasSettings, ...result },
      }));
    } catch (error) {
      logger.error('Failed to check project settings:', error);
    }
  },
});
```

**Step 4: Wire into store**

Add to `src/renderer/store/types.ts`:
```typescript
import type { ClaudeConfigSlice } from './slices/claudeConfigSlice';
```

Add `ClaudeConfigSlice` to the `AppState` intersection type.

Add to `src/renderer/store/index.ts`:
```typescript
import { createClaudeConfigSlice } from './slices/claudeConfigSlice';
```

Add `...createClaudeConfigSlice(...args)` to the store creation.

**Step 5: Run tests**

Run: `pnpm vitest run test/renderer/store/claudeConfigSlice.test.ts`
Expected: PASS

**Step 6: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

**Step 7: Commit**

```bash
git add src/renderer/store/slices/claudeConfigSlice.ts src/renderer/store/types.ts src/renderer/store/index.ts test/renderer/store/claudeConfigSlice.test.ts
git commit -m "feat(claude-config): add claudeConfigSlice to Zustand store"
```

---

## Task 6: Settings Tab Integration — Add "Claude Config" Tab

**Files:**
- Modify: `src/renderer/components/settings/SettingsTabs.tsx` — add tab
- Modify: `src/renderer/components/settings/SettingsView.tsx` — render section
- Create: `src/renderer/components/settings/sections/ClaudeConfigSection.tsx`
- Modify: `src/renderer/components/settings/sections/index.ts` — add export

**Step 1: Add 'claude-config' to SettingsSection type and tabs array**

In `src/renderer/components/settings/SettingsTabs.tsx`:

Update the type:
```typescript
export type SettingsSection = 'general' | 'connection' | 'workspace' | 'notifications' | 'advanced' | 'claude-config';
```

Add to the `tabs` array:
```typescript
  { id: 'claude-config', label: 'Claude Config', icon: FileCode2 },
```

Add import: `import { Bell, FileCode2, HardDrive, Server, Settings, Wrench } from 'lucide-react';`

**Step 2: Create stub ClaudeConfigSection**

```typescript
// src/renderer/components/settings/sections/ClaudeConfigSection.tsx
import { useEffect } from 'react';

import { useStore } from '@renderer/store';
import { Loader2 } from 'lucide-react';

export const ClaudeConfigSection = (): React.JSX.Element => {
  const claudeVersion = useStore((s) => s.claudeVersion);
  const globalConfig = useStore((s) => s.claudeGlobalConfig);
  const loading = useStore((s) => s.claudeConfigLoading);
  const error = useStore((s) => s.claudeConfigError);
  const fetchVersion = useStore((s) => s.fetchClaudeVersion);
  const fetchGlobal = useStore((s) => s.fetchClaudeGlobalConfig);

  useEffect(() => {
    void fetchVersion();
    void fetchGlobal();
  }, [fetchVersion, fetchGlobal]);

  if (loading) {
    return (
      <div className="flex items-center gap-3 py-8" style={{ color: 'var(--color-text-muted)' }}>
        <Loader2 className="size-4 animate-spin" />
        <span className="text-sm">Loading Claude Code settings...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2">
        <p className="text-sm text-red-400">{error}</p>
      </div>
    );
  }

  return (
    <div>
      {/* Version header */}
      <div className="mb-6 flex items-center gap-3">
        {claudeVersion ? (
          <span
            className="rounded-md px-3 py-1 text-sm font-medium"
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
            className="rounded-md px-3 py-1 text-sm"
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

      {/* Placeholder — full form editor built in Task 7 */}
      {globalConfig && (
        <div className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          <p>
            Settings loaded from {globalConfig.user.exists ? 1 : 0} file(s).
            {globalConfig.resolved.length} resolved settings.
          </p>
        </div>
      )}
    </div>
  );
};
```

**Step 3: Export from sections barrel**

Add to `src/renderer/components/settings/sections/index.ts`:
```typescript
export { ClaudeConfigSection } from './ClaudeConfigSection';
```

**Step 4: Render in SettingsView**

Add import in `src/renderer/components/settings/SettingsView.tsx`:
```typescript
import {
  AdvancedSection,
  ClaudeConfigSection,
  ConnectionSection,
  GeneralSection,
  NotificationsSection,
  WorkspaceSection,
} from './sections';
```

Add render block after the advanced section block:
```typescript
          {activeSection === 'claude-config' && <ClaudeConfigSection />}
```

**Step 5: Run typecheck and dev server**

Run: `pnpm typecheck`
Expected: PASS

Run: `pnpm dev` — verify the "Claude Config" tab appears in Settings and shows version/loading state.

**Step 6: Commit**

```bash
git add src/renderer/components/settings/SettingsTabs.tsx src/renderer/components/settings/SettingsView.tsx src/renderer/components/settings/sections/ClaudeConfigSection.tsx src/renderer/components/settings/sections/index.ts
git commit -m "feat(claude-config): add Claude Config tab to settings UI"
```

---

## Task 7: Form Editor — Source Badges & Setting Fields

**Files:**
- Create: `src/renderer/components/settings/components/SourceBadge.tsx`
- Create: `src/renderer/components/settings/components/StringListEditor.tsx`
- Create: `src/renderer/components/settings/components/KeyValueEditor.tsx`
- Modify: `src/renderer/components/settings/sections/ClaudeConfigSection.tsx` — full form

**Step 1: Create SourceBadge component**

```typescript
// src/renderer/components/settings/components/SourceBadge.tsx
import { Lock } from 'lucide-react';

import type { ClaudeConfigLevel } from '@shared/types/claudeConfig';

interface SourceBadgeProps {
  readonly level: ClaudeConfigLevel;
}

const BADGE_STYLES: Record<ClaudeConfigLevel, { bg: string; text: string; label: string }> = {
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
```

**Step 2: Create StringListEditor component**

```typescript
// src/renderer/components/settings/components/StringListEditor.tsx
import { useCallback, useState } from 'react';

import { Plus, X } from 'lucide-react';

interface StringListEditorProps {
  readonly items: string[];
  readonly onChange: (items: string[]) => void;
  readonly placeholder?: string;
  readonly disabled?: boolean;
}

export const StringListEditor = ({
  items,
  onChange,
  placeholder = 'Add item...',
  disabled = false,
}: StringListEditorProps): React.JSX.Element => {
  const [input, setInput] = useState('');

  const handleAdd = useCallback(() => {
    const trimmed = input.trim();
    if (trimmed && !items.includes(trimmed)) {
      onChange([...items, trimmed]);
      setInput('');
    }
  }, [input, items, onChange]);

  const handleRemove = useCallback(
    (index: number) => {
      onChange(items.filter((_, i) => i !== index));
    },
    [items, onChange]
  );

  return (
    <div className="space-y-2">
      {/* Existing items */}
      <div className="flex flex-wrap gap-1">
        {items.map((item, index) => (
          <span
            key={`${item}-${index}`}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--color-border)',
            }}
          >
            <span className="font-mono">{item}</span>
            {!disabled && (
              <button onClick={() => handleRemove(index)} className="hover:text-red-400">
                <X className="size-3" />
              </button>
            )}
          </span>
        ))}
      </div>

      {/* Add input */}
      {!disabled && (
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder={placeholder}
            className="flex-1 rounded px-2 py-1 text-xs"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text)',
              border: '1px solid var(--color-border)',
            }}
          />
          <button
            onClick={handleAdd}
            className="rounded p-1 transition-colors hover:bg-white/5"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Plus className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
};
```

**Step 3: Create KeyValueEditor component**

```typescript
// src/renderer/components/settings/components/KeyValueEditor.tsx
import { useCallback, useState } from 'react';

import { Plus, X } from 'lucide-react';

interface KeyValueEditorProps {
  readonly data: Record<string, unknown>;
  readonly onChange: (data: Record<string, unknown>) => void;
  readonly keyPlaceholder?: string;
  readonly valuePlaceholder?: string;
  readonly disabled?: boolean;
}

export const KeyValueEditor = ({
  data,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  disabled = false,
}: KeyValueEditorProps): React.JSX.Element => {
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');

  const entries = Object.entries(data);

  const handleAdd = useCallback(() => {
    const trimmedKey = newKey.trim();
    if (trimmedKey) {
      onChange({ ...data, [trimmedKey]: newValue || true });
      setNewKey('');
      setNewValue('');
    }
  }, [newKey, newValue, data, onChange]);

  const handleRemove = useCallback(
    (key: string) => {
      const updated = { ...data };
      delete updated[key];
      onChange(updated);
    },
    [data, onChange]
  );

  return (
    <div className="space-y-2">
      {entries.map(([key, value]) => (
        <div
          key={key}
          className="flex items-center gap-2 rounded px-2 py-1 text-xs"
          style={{
            backgroundColor: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
          }}
        >
          <span className="font-mono" style={{ color: 'var(--color-text-secondary)' }}>
            {key}
          </span>
          <span style={{ color: 'var(--color-text-muted)' }}>=</span>
          <span className="font-mono" style={{ color: 'var(--color-text)' }}>
            {String(value)}
          </span>
          {!disabled && (
            <button
              onClick={() => handleRemove(key)}
              className="ml-auto hover:text-red-400"
              style={{ color: 'var(--color-text-muted)' }}
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      ))}

      {!disabled && (
        <div className="flex gap-2">
          <input
            type="text"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            placeholder={keyPlaceholder}
            className="w-1/3 rounded px-2 py-1 text-xs"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text)',
              border: '1px solid var(--color-border)',
            }}
          />
          <input
            type="text"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder={valuePlaceholder}
            className="flex-1 rounded px-2 py-1 text-xs"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text)',
              border: '1px solid var(--color-border)',
            }}
          />
          <button
            onClick={handleAdd}
            className="rounded p-1 transition-colors hover:bg-white/5"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Plus className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
};
```

**Step 4: Build the full ClaudeConfigSection**

Replace `src/renderer/components/settings/sections/ClaudeConfigSection.tsx` with the full implementation. This is the largest file — it renders collapsible sections for each settings group (Permissions, Model, Hooks, Plugins, Environment, Advanced) using:
- `SettingsSectionHeader` for section headers
- `SettingRow` + `SettingsToggle` for booleans
- `SettingRow` + `SettingsSelect` for enums
- `SettingRow` + text inputs for strings
- `SettingRow` + `StringListEditor` for string arrays
- `SettingRow` + `KeyValueEditor` for objects
- `SourceBadge` on each field showing where the value comes from
- Validation warnings displayed inline

The section should load config via `useStore` selectors and call `updateClaudeGlobalSetting` on changes.

**Note to implementer:** This component will be large (~300-400 lines). Follow the pattern from `GeneralSection.tsx` — props from parent, callbacks via store actions, `useCallback` for handlers, CSS variable styling. Use `getSettingsBySection()` from the schema to iterate settings per section. Each field checks the `resolved` array to determine the source level for its `SourceBadge`.

**Step 5: Run typecheck and visual test**

Run: `pnpm typecheck`
Run: `pnpm dev` — navigate to Settings > Claude Config, verify:
- Version badge displays
- Sections render with source badges
- Toggles, selects, and list editors work
- Changes write to the correct file

**Step 6: Commit**

```bash
git add src/renderer/components/settings/components/SourceBadge.tsx src/renderer/components/settings/components/StringListEditor.tsx src/renderer/components/settings/components/KeyValueEditor.tsx src/renderer/components/settings/sections/ClaudeConfigSection.tsx
git commit -m "feat(claude-config): add form editor with source badges and field controls"
```

---

## Task 8: Dashboard Config Badges

**Files:**
- Modify: `src/renderer/components/dashboard/DashboardView.tsx` — add badge and click handler

**Step 1: Add config badge to RepositoryCard**

In `DashboardView.tsx`, the `RepositoryCard` component:

1. Accept new prop: `hasSettings: boolean`
2. Accept new prop: `onSettingsClick: () => void`
3. Show a small `Settings` icon badge when `hasSettings` is true
4. Clicking the badge calls `onSettingsClick` (stops propagation to avoid also selecting the project)

In the `ProjectsGrid` component:
1. Call `checkProjectHasSettings` with all project paths on mount
2. Read `projectHasSettings` from store
3. Pass `hasSettings` and `onSettingsClick` to each `RepositoryCard`
4. `onSettingsClick` opens the settings tab with `claude-config` section and stores the project path for scoping

**Step 2: Wire up the click handler**

The click handler should:
1. Call `openSettingsTab('claude-config')` from the config slice
2. Call `fetchClaudeProjectConfig(projectPath)` from the claude config slice

The `ClaudeConfigSection` should detect when a project config is loaded and switch to project view.

**Step 3: Run typecheck and visual test**

Run: `pnpm typecheck`
Run: `pnpm dev` — verify badges appear on projects that have `.claude/settings.json`

**Step 4: Commit**

```bash
git add src/renderer/components/dashboard/DashboardView.tsx
git commit -m "feat(claude-config): add config badges to dashboard project cards"
```

---

## Task 9: Validation Display & Health Indicators

**Files:**
- Modify: `src/renderer/components/settings/sections/ClaudeConfigSection.tsx` — add validation display
- Modify: `src/renderer/components/settings/SettingsTabs.tsx` — add warning count badge

**Step 1: Add validation on load**

In `ClaudeConfigSection`, after loading global config, run validation:
```typescript
useEffect(() => {
  if (globalConfig?.user.exists) {
    void validateClaudeConfig(globalConfig.user.data, 'user', globalConfig.user.path);
  }
}, [globalConfig, validateClaudeConfig]);
```

**Step 2: Display validation results inline**

For each setting field, check if there are validation results for that key. If so:
- `error` level: red border + error message below field
- `warning` level (deprecated): yellow banner with "Migrate" button
- `info` level (unknown): dim info text

**Step 3: Add warning count badge to SettingsTabs**

Pass `validationCount` as a prop to `SettingsTabs`. Display it as a small yellow badge next to "Claude Config" tab label when count > 0.

**Step 4: Run visual test**

Run: `pnpm dev` — intentionally add an unknown key or type mismatch to `~/.claude/settings.json`, verify warning appears.

**Step 5: Commit**

```bash
git add src/renderer/components/settings/sections/ClaudeConfigSection.tsx src/renderer/components/settings/SettingsTabs.tsx
git commit -m "feat(claude-config): add validation display and health indicators"
```

---

## Task 10: File Watching for External Changes

**Files:**
- Modify: `src/renderer/components/settings/sections/ClaudeConfigSection.tsx` — add file watching

**Step 1: Add file watcher effect**

Use the existing `api.onFileChange` pattern. When the Claude Config section is mounted, set up a watcher for `~/.claude/settings.json` changes.

However, since the existing `FileWatcher` watches session files, we need a simpler approach: **poll on focus**. Add a `visibilitychange` listener that re-fetches config when the window regains focus:

```typescript
useEffect(() => {
  const handleFocus = () => {
    void fetchGlobal();
  };
  window.addEventListener('focus', handleFocus);
  return () => window.removeEventListener('focus', handleFocus);
}, [fetchGlobal]);
```

This is lightweight, handles git pulls / external edits, and requires no new infrastructure.

**Step 2: Run visual test**

Run: `pnpm dev` — open Settings > Claude Config, edit `~/.claude/settings.json` in another editor, switch back to the app, verify settings refresh.

**Step 3: Commit**

```bash
git add src/renderer/components/settings/sections/ClaudeConfigSection.tsx
git commit -m "feat(claude-config): refresh settings on window focus"
```

---

## Task 11: Final Integration & Quality

**Step 1: Run full test suite**

Run: `pnpm test`
Expected: All existing tests pass, new tests pass

**Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: No type errors

**Step 3: Run lint and format**

Run: `pnpm lint:fix && pnpm format`
Expected: Clean

**Step 4: Manual smoke test**

1. Open Settings > Claude Config — version displays, settings load
2. Toggle a boolean setting — verify file writes correctly
3. Edit a string list (permissions.allow) — add/remove items
4. Check dashboard — projects with `.claude/settings.json` show badge
5. Click badge — navigates to Claude Config in project context
6. Edit `~/.claude/settings.json` externally — verify refresh on focus
7. Add invalid key — verify warning appears

**Step 5: Commit any final fixes**

```bash
git add -A
git commit -m "feat(claude-config): final integration and polish"
```
