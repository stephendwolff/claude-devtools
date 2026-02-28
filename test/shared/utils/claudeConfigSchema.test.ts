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
