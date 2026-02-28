import { describe, expect, it } from 'vitest';

import { validateClaudeConfig } from '@shared/utils/claudeConfigValidator';

import type { ClaudeConfigLevel } from '@shared/types/claudeConfig';

describe('claudeConfigValidator', () => {
  const level: ClaudeConfigLevel = 'user';
  const sourcePath = '~/.claude/settings.json';

  it('reports unknown top-level keys', () => {
    const results = validateClaudeConfig({ totallyFakeKey: true }, level, sourcePath);
    const unknown = results.filter((r) => r.category === 'unknown');
    expect(unknown.length).toBeGreaterThan(0);
    expect(unknown[0].key).toBe('totallyFakeKey');
  });

  it('reports type mismatches', () => {
    const results = validateClaudeConfig({ alwaysThinkingEnabled: 'yes' }, level, sourcePath);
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
    const results = validateClaudeConfig({ deprecatedTestKey: true }, level, sourcePath, [
      { key: 'deprecatedTestKey', deprecatedIn: '1.0.0', replacedBy: 'newKey' },
    ]);
    const deprecated = results.filter((r) => r.category === 'deprecated');
    expect(deprecated.length).toBe(1);
    expect(deprecated[0].fix?.action).toBe('rename');
    expect(deprecated[0].fix?.target).toBe('newKey');
  });
});
