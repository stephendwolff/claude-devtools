import { createLogger } from '@shared/utils/logger';
import * as childProcess from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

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
    return path.join(os.homedir(), '.claude');
  }

  /** Detect Claude Code version by running `claude --version` */
  getVersion(): ClaudeVersionInfo | null {
    if (this.versionCache !== undefined) return this.versionCache;

    try {
      // eslint-disable-next-line sonarjs/no-os-command-from-path -- detecting if claude CLI is installed
      const output = childProcess.execSync('claude --version', {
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
    const user = this.readSettingsFile(path.join(this.claudeDir, 'settings.json'), 'user');
    const local = this.readSettingsFile(path.join(this.claudeDir, 'settings.local.json'), 'local');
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
    const localPath = path.join(projectPath, '.claude', 'settings.local.json');

    // Return null only if neither project settings file exists
    if (!fs.existsSync(settingsPath) && !fs.existsSync(localPath)) return null;

    const project = this.readSettingsFile(settingsPath, 'project');
    const projectLocal = this.readSettingsFile(localPath, 'local');
    const inherited = this.getGlobalConfig();

    return { project, projectLocal, inherited };
  }

  /** Update a setting in a global-level file (user or local) */
  updateGlobalConfig(
    level: 'user' | 'local',
    keyPath: string[],
    value: unknown
  ): ClaudeGlobalConfig {
    const filePath =
      level === 'user'
        ? path.join(this.claudeDir, 'settings.json')
        : path.join(this.claudeDir, 'settings.local.json');

    this.writeSettingToFile(filePath, keyPath, value);
    return this.getGlobalConfig();
  }

  /** Update a setting in a project settings file */
  updateProjectConfig(
    projectPath: string,
    keyPath: string[],
    value: unknown
  ): ClaudeProjectConfig | null {
    const filePath = path.join(projectPath, '.claude', 'settings.json');
    this.writeSettingToFile(filePath, keyPath, value);
    return this.getProjectConfig(projectPath);
  }

  /** Batch check which projects have .claude/settings.json or .claude/settings.local.json */
  hasProjectSettings(projectPaths: string[]): Record<string, boolean> {
    const result: Record<string, boolean> = {};
    for (const p of projectPaths) {
      result[p] =
        fs.existsSync(path.join(p, '.claude', 'settings.json')) ||
        fs.existsSync(path.join(p, '.claude', 'settings.local.json'));
    }
    return result;
  }

  /** Remove a setting from a global-level file (user or local). Cannot remove from managed/project. */
  removeSetting(level: 'user' | 'local', keyPath: string[]): ClaudeGlobalConfig {
    if (keyPath.length === 0) {
      return this.getGlobalConfig();
    }

    const filePath = this.getFilePathForLevel(level);
    if (!filePath || !fs.existsSync(filePath)) {
      return this.getGlobalConfig();
    }
    this.removeKeyFromFile(filePath, keyPath);
    return this.getGlobalConfig();
  }

  /** Copy a setting from one level to another, optionally removing from source. */
  moveSetting(
    sourceLevel: ClaudeConfigLevel,
    targetLevel: 'user' | 'local',
    keyPath: string[],
    removeFromSource: boolean
  ): ClaudeGlobalConfig {
    // Read the source value
    const sourceFile = this.getFilePathForLevel(sourceLevel);
    if (!sourceFile || !fs.existsSync(sourceFile)) {
      return this.getGlobalConfig();
    }

    let sourceData: Record<string, unknown> = {};
    try {
      sourceData = JSON.parse(fs.readFileSync(sourceFile, 'utf-8')) as Record<string, unknown>;
    } catch {
      return this.getGlobalConfig();
    }

    const value = this.getNestedValue(sourceData, keyPath.join('.'));
    if (value === undefined) {
      return this.getGlobalConfig();
    }

    // Write to target
    const targetFile = this.getFilePathForLevel(targetLevel);
    if (!targetFile) {
      return this.getGlobalConfig();
    }
    this.writeSettingToFile(targetFile, keyPath, value);

    // Optionally remove from source (only user/local)
    if (removeFromSource && (sourceLevel === 'user' || sourceLevel === 'local')) {
      this.removeKeyFromFile(sourceFile, keyPath);
    }

    return this.getGlobalConfig();
  }

  // ── Private helpers ─────────────────────────────────────────────────

  private getFilePathForLevel(level: ClaudeConfigLevel): string | null {
    switch (level) {
      case 'user':
        return path.join(this.claudeDir, 'settings.json');
      case 'local':
        return path.join(this.claudeDir, 'settings.local.json');
      case 'managed':
        return path.join(this.claudeDir, 'managed-settings.json');
      default:
        return null;
    }
  }

  private removeKeyFromFile(filePath: string, keyPath: string[]): void {
    if (keyPath.length === 0 || !fs.existsSync(filePath)) return;

    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
    } catch {
      return;
    }

    let current: Record<string, unknown> = data;
    for (let i = 0; i < keyPath.length - 1; i++) {
      const key = keyPath[i];
      if (typeof current[key] !== 'object' || current[key] === null) return;
      current = current[key] as Record<string, unknown>;
    }
    delete current[keyPath[keyPath.length - 1]];

    fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  }

  private readSettingsFile(filePath: string, level: ClaudeConfigLevel): ClaudeSettingsFile {
    const exists = fs.existsSync(filePath);
    let data: Record<string, unknown> = {};

    if (exists) {
      try {
        const raw = fs.readFileSync(filePath, 'utf-8');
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
    if (fs.existsSync(filePath)) {
      try {
        data = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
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
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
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
      const overrides: { level: ClaudeConfigLevel; value: unknown }[] = [];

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
