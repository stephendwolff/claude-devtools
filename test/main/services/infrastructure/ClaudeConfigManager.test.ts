import * as childProcess from 'child_process';
import * as fs from 'fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock logger before importing the module under test
vi.mock('@shared/utils/logger', () => ({
  createLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

// Mock fs, child_process, os using importActual to preserve defaults
vi.mock('fs', async () => {
  const actual = await vi.importActual<typeof import('fs')>('fs');
  return {
    ...actual,
    existsSync: vi.fn(),
    readFileSync: vi.fn(),
    writeFileSync: vi.fn(),
    mkdirSync: vi.fn(),
  };
});
vi.mock('child_process', async () => {
  const actual = await vi.importActual<typeof import('child_process')>('child_process');
  return {
    ...actual,
    execSync: vi.fn(),
  };
});
vi.mock('os', async () => {
  const actual = await vi.importActual<typeof import('os')>('os');
  return {
    ...actual,
    homedir: vi.fn(() => '/mock-home'),
  };
});

import { ClaudeConfigManager } from '@main/services/infrastructure/ClaudeConfigManager';

describe('ClaudeConfigManager', () => {
  let manager: ClaudeConfigManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = new ClaudeConfigManager();
  });

  describe('getVersion', () => {
    it('returns version when claude is on PATH', () => {
      vi.mocked(childProcess.execSync).mockReturnValue(Buffer.from('1.0.34\n'));
      const result = manager.getVersion();
      expect(result).toEqual({ version: '1.0.34', path: 'claude' });
    });

    it('returns null when claude is not found', () => {
      vi.mocked(childProcess.execSync).mockImplementation(() => {
        throw new Error('command not found');
      });
      const result = manager.getVersion();
      expect(result).toBeNull();
    });

    it('caches version result', () => {
      vi.mocked(childProcess.execSync).mockReturnValue(Buffer.from('1.0.34\n'));
      manager.getVersion();
      manager.getVersion();
      expect(childProcess.execSync).toHaveBeenCalledTimes(1);
    });
  });

  describe('getGlobalConfig', () => {
    it('reads user and local settings files', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue(
        JSON.stringify({ permissions: { defaultMode: 'default' } })
      );

      const config = manager.getGlobalConfig();
      expect(config.user.exists).toBe(true);
      expect(config.user.data).toHaveProperty('permissions');
    });

    it('handles missing files gracefully', () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);

      const config = manager.getGlobalConfig();
      expect(config.user.exists).toBe(false);
      expect(config.user.data).toEqual({});
    });
  });

  describe('getProjectConfig', () => {
    it('reads project settings file', () => {
      vi.mocked(fs.existsSync).mockImplementation((p) =>
        String(p).includes('.claude/settings.json')
      );
      vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify({ hooks: { PreToolUse: [] } }));

      const config = manager.getProjectConfig('/some/project');
      expect(config).not.toBeNull();
      expect(config!.project.data).toHaveProperty('hooks');
    });

    it('returns null when project has no settings', () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);

      const config = manager.getProjectConfig('/some/project');
      expect(config).toBeNull();
    });
  });

  describe('updateGlobalConfig', () => {
    it('writes to user settings file', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue(
        JSON.stringify({ permissions: { defaultMode: 'default' } })
      );

      manager.updateGlobalConfig('user', ['permissions', 'defaultMode'], 'plan');

      expect(fs.writeFileSync).toHaveBeenCalled();
      const written = JSON.parse(vi.mocked(fs.writeFileSync).mock.calls[0][1] as string);
      expect(written.permissions.defaultMode).toBe('plan');
    });

    it('writes to local settings file', () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);

      manager.updateGlobalConfig('local', ['model'], 'claude-opus-4-6');

      expect(fs.writeFileSync).toHaveBeenCalled();
      const written = JSON.parse(vi.mocked(fs.writeFileSync).mock.calls[0][1] as string);
      expect(written.model).toBe('claude-opus-4-6');
    });
  });

  describe('hasProjectSettings', () => {
    it('batch checks project settings existence', () => {
      vi.mocked(fs.existsSync).mockImplementation(
        (p) => String(p) === '/proj-a/.claude/settings.json'
      );

      const result = manager.hasProjectSettings(['/proj-a', '/proj-b']);
      expect(result).toEqual({ '/proj-a': true, '/proj-b': false });
    });
  });

  describe('removeSetting', () => {
    it('removes a top-level key from user settings', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue(
        JSON.stringify({ model: 'claude-sonnet-4-6', effortLevel: 'high' })
      );

      manager.removeSetting('user', ['model']);

      expect(fs.writeFileSync).toHaveBeenCalled();
      const written = JSON.parse(vi.mocked(fs.writeFileSync).mock.calls[0][1] as string);
      expect(written.model).toBeUndefined();
      expect(written.effortLevel).toBe('high');
    });

    it('removes a nested key from local settings', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue(
        JSON.stringify({ permissions: { defaultMode: 'plan', allow: ['Bash(git:*)'] } })
      );

      manager.removeSetting('local', ['permissions', 'defaultMode']);

      expect(fs.writeFileSync).toHaveBeenCalled();
      const written = JSON.parse(vi.mocked(fs.writeFileSync).mock.calls[0][1] as string);
      expect(written.permissions.defaultMode).toBeUndefined();
      expect(written.permissions.allow).toEqual(['Bash(git:*)']);
    });

    it('returns refreshed global config after removal', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify({ model: 'opus' }));

      const result = manager.removeSetting('user', ['model']);

      expect(result).toHaveProperty('user');
      expect(result).toHaveProperty('merged');
      expect(result).toHaveProperty('resolved');
    });

    it('handles removing from non-existent file gracefully', () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);

      const result = manager.removeSetting('user', ['model']);

      expect(fs.writeFileSync).not.toHaveBeenCalled();
      expect(result).toHaveProperty('merged');
    });
  });

  describe('moveSetting', () => {
    it('copies a setting from user to local', () => {
      // First call (user file) returns the setting; second call (local file) returns empty
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync)
        .mockReturnValueOnce(JSON.stringify({ model: 'claude-opus-4-6' })) // read source (user)
        .mockReturnValueOnce(JSON.stringify({})) // read target (local) for write
        .mockReturnValue(JSON.stringify({})); // subsequent reads for getGlobalConfig

      manager.moveSetting('user', 'local', ['model'], false);

      // Should have written to local file
      expect(fs.writeFileSync).toHaveBeenCalled();
      const writeCalls = vi.mocked(fs.writeFileSync).mock.calls;
      const lastWrite = JSON.parse(writeCalls[writeCalls.length - 1][1] as string);
      expect(lastWrite.model).toBe('claude-opus-4-6');
    });

    it('moves a setting (copy + remove) when removeFromSource is true', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync)
        .mockReturnValueOnce(JSON.stringify({ model: 'opus', effortLevel: 'high' })) // read source
        .mockReturnValueOnce(JSON.stringify({})) // read target for write
        .mockReturnValueOnce(JSON.stringify({ model: 'opus', effortLevel: 'high' })) // read source for remove
        .mockReturnValue(JSON.stringify({})); // subsequent reads

      manager.moveSetting('user', 'local', ['model'], true);

      // Should have written twice: once to target, once to source (remove)
      expect(fs.writeFileSync).toHaveBeenCalledTimes(2);
    });

    it('returns refreshed global config', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify({ model: 'opus' }));

      const result = manager.moveSetting('user', 'local', ['model'], false);

      expect(result).toHaveProperty('user');
      expect(result).toHaveProperty('local');
      expect(result).toHaveProperty('merged');
    });

    it('handles missing source value gracefully', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify({}));

      const result = manager.moveSetting('user', 'local', ['nonexistent'], false);

      // Should not write anything — source key doesn't exist
      expect(fs.writeFileSync).not.toHaveBeenCalled();
      expect(result).toHaveProperty('merged');
    });
  });
});
