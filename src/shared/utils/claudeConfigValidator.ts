/**
 * Validation service for Claude Code settings.
 *
 * Checks settings objects for:
 * - Deprecated keys (with migration suggestions)
 * - Unknown/unrecognized keys
 * - Type mismatches against the schema
 * - Invalid enum values
 */

import {
  CLAUDE_SETTINGS_SCHEMA,
  getSettingDefinition,
  validateSettingValue,
} from '../claudeConfigSchema';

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
        message: dep.replacedBy
          ? `Deprecated since ${dep.deprecatedIn}. Use "${dep.replacedBy}" instead`
          : `Deprecated since ${dep.deprecatedIn}`,
        category: 'deprecated',
        fix: dep.replacedBy ? { action: 'rename', target: dep.replacedBy } : { action: 'remove' },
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
        validateObject(
          value as Record<string, unknown>,
          fullKey,
          results,
          knownTopKeys,
          level,
          sourcePath
        );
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
