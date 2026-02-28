/**
 * Claude Config slice unit tests.
 * Tests Claude Code settings state management including fetching, updating, and validation.
 */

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
      removeSetting: vi.fn(),
      moveSetting: vi.fn(),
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
      selectedClaudeProjectPath: null,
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

    it('handles errors gracefully', async () => {
      vi.mocked(api.claudeConfig.getVersion).mockRejectedValue(new Error('not found'));

      await useStore.getState().fetchClaudeVersion();

      // Should not throw; version stays null
      expect(useStore.getState().claudeVersion).toBeNull();
      // Expected logger.error call — clear spy so afterEach check passes
      vi.mocked(console.error).mockClear();
    });
  });

  describe('fetchClaudeGlobalConfig', () => {
    it('fetches and stores global config', async () => {
      const mockConfig = {
        user: { level: 'user', path: '~/.claude/settings.json', data: {}, exists: true },
        local: {
          level: 'local',
          path: '~/.claude/settings.local.json',
          data: {},
          exists: false,
        },
        managed: {
          level: 'managed',
          path: '~/.claude/managed-settings.json',
          data: {},
          exists: false,
        },
        merged: {},
        resolved: [],
      };
      vi.mocked(api.claudeConfig.getGlobal).mockResolvedValue(mockConfig as never);

      await useStore.getState().fetchClaudeGlobalConfig();

      expect(useStore.getState().claudeGlobalConfig).toEqual(mockConfig);
      expect(useStore.getState().claudeConfigLoading).toBe(false);
    });

    it('sets loading state during fetch', async () => {
      let resolvePromise: (value: unknown) => void;
      const pendingPromise = new Promise((resolve) => {
        resolvePromise = resolve;
      });
      vi.mocked(api.claudeConfig.getGlobal).mockReturnValue(pendingPromise as never);

      const fetchPromise = useStore.getState().fetchClaudeGlobalConfig();

      expect(useStore.getState().claudeConfigLoading).toBe(true);

      resolvePromise!({
        user: { level: 'user', path: '', data: {}, exists: false },
        local: { level: 'local', path: '', data: {}, exists: false },
        managed: { level: 'managed', path: '', data: {}, exists: false },
        merged: {},
        resolved: [],
      });

      await fetchPromise;
      expect(useStore.getState().claudeConfigLoading).toBe(false);
    });

    it('sets error state on failure', async () => {
      vi.mocked(api.claudeConfig.getGlobal).mockRejectedValue(new Error('permission denied'));

      await useStore.getState().fetchClaudeGlobalConfig();

      expect(useStore.getState().claudeConfigError).toBe('permission denied');
      expect(useStore.getState().claudeConfigLoading).toBe(false);
    });
  });

  describe('fetchClaudeProjectConfig', () => {
    it('fetches and stores project config by path', async () => {
      const mockProjectConfig = {
        project: {
          level: 'project',
          path: '/proj/.claude/settings.json',
          data: { model: 'claude-sonnet-4-6' },
          exists: true,
        },
        inherited: {
          user: { level: 'user', path: '', data: {}, exists: false },
          local: { level: 'local', path: '', data: {}, exists: false },
          managed: { level: 'managed', path: '', data: {}, exists: false },
          merged: {},
          resolved: [],
        },
      };
      vi.mocked(api.claudeConfig.getProject).mockResolvedValue(mockProjectConfig as never);

      await useStore.getState().fetchClaudeProjectConfig('/proj');

      expect(useStore.getState().claudeProjectConfigs['/proj']).toEqual(mockProjectConfig);
    });

    it('does not store null project config', async () => {
      vi.mocked(api.claudeConfig.getProject).mockResolvedValue(null);

      await useStore.getState().fetchClaudeProjectConfig('/nonexistent');

      expect(useStore.getState().claudeProjectConfigs['/nonexistent']).toBeUndefined();
    });
  });

  describe('updateClaudeGlobalSetting', () => {
    it('updates global setting and refreshes config', async () => {
      const updatedConfig = {
        user: {
          level: 'user',
          path: '~/.claude/settings.json',
          data: { model: 'claude-opus-4-6' },
          exists: true,
        },
        local: { level: 'local', path: '', data: {}, exists: false },
        managed: { level: 'managed', path: '', data: {}, exists: false },
        merged: { model: 'claude-opus-4-6' },
        resolved: [{ key: 'model', value: 'claude-opus-4-6', level: 'user' }],
      };
      vi.mocked(api.claudeConfig.updateGlobal).mockResolvedValue(updatedConfig as never);

      await useStore.getState().updateClaudeGlobalSetting('user', ['model'], 'claude-opus-4-6');

      expect(api.claudeConfig.updateGlobal).toHaveBeenCalledWith(
        'user',
        ['model'],
        'claude-opus-4-6'
      );
      expect(useStore.getState().claudeGlobalConfig).toEqual(updatedConfig);
    });

    it('sets error state on failure', async () => {
      vi.mocked(api.claudeConfig.updateGlobal).mockRejectedValue(new Error('write failed'));

      await useStore.getState().updateClaudeGlobalSetting('user', ['model'], 'bad');

      expect(useStore.getState().claudeConfigError).toBe('write failed');
      // Expected logger.error call — clear spy so afterEach check passes
      vi.mocked(console.error).mockClear();
    });
  });

  describe('updateClaudeProjectSetting', () => {
    it('updates project setting and stores result', async () => {
      const updatedProjectConfig = {
        project: {
          level: 'project',
          path: '/proj/.claude/settings.json',
          data: { model: 'claude-sonnet-4-6' },
          exists: true,
        },
        inherited: {
          user: { level: 'user', path: '', data: {}, exists: false },
          local: { level: 'local', path: '', data: {}, exists: false },
          managed: { level: 'managed', path: '', data: {}, exists: false },
          merged: {},
          resolved: [],
        },
      };
      vi.mocked(api.claudeConfig.updateProject).mockResolvedValue(updatedProjectConfig as never);

      await useStore.getState().updateClaudeProjectSetting('/proj', ['model'], 'claude-sonnet-4-6');

      expect(api.claudeConfig.updateProject).toHaveBeenCalledWith(
        '/proj',
        ['model'],
        'claude-sonnet-4-6'
      );
      expect(useStore.getState().claudeProjectConfigs['/proj']).toEqual(updatedProjectConfig);
    });

    it('does not store null result', async () => {
      vi.mocked(api.claudeConfig.updateProject).mockResolvedValue(null);

      await useStore.getState().updateClaudeProjectSetting('/proj', ['model'], 'val');

      expect(useStore.getState().claudeProjectConfigs['/proj']).toBeUndefined();
    });

    it('sets error state on failure', async () => {
      vi.mocked(api.claudeConfig.updateProject).mockRejectedValue(new Error('write failed'));

      await useStore.getState().updateClaudeProjectSetting('/proj', ['model'], 'bad');

      expect(useStore.getState().claudeConfigError).toBe('write failed');
      // Expected logger.error call — clear spy so afterEach check passes
      vi.mocked(console.error).mockClear();
    });
  });

  describe('validateClaudeConfig', () => {
    it('validates config and stores results', async () => {
      const mockResults = [
        {
          level: 'warning',
          key: 'oldSetting',
          message: 'Deprecated',
          category: 'deprecated',
          sourceLevel: 'user',
          sourcePath: '~/.claude/settings.json',
        },
      ];
      vi.mocked(api.claudeConfig.validate).mockResolvedValue(mockResults as never);

      await useStore
        .getState()
        .validateClaudeConfig({ oldSetting: true }, 'user', '~/.claude/settings.json');

      expect(useStore.getState().claudeValidationResults).toEqual(mockResults);
    });

    it('handles errors gracefully', async () => {
      vi.mocked(api.claudeConfig.validate).mockRejectedValue(new Error('validation failed'));

      await useStore.getState().validateClaudeConfig({}, 'user', '');

      // Should not throw; results stay empty
      expect(useStore.getState().claudeValidationResults).toEqual([]);
      // Expected logger.error call — clear spy so afterEach check passes
      vi.mocked(console.error).mockClear();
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

    it('merges with existing results', async () => {
      useStore.setState({
        projectHasSettings: { '/existing': true },
      });

      vi.mocked(api.claudeConfig.hasSettings).mockResolvedValue({
        '/new-proj': false,
      });

      await useStore.getState().checkProjectHasSettings(['/new-proj']);

      expect(useStore.getState().projectHasSettings).toEqual({
        '/existing': true,
        '/new-proj': false,
      });
    });

    it('handles errors gracefully', async () => {
      vi.mocked(api.claudeConfig.hasSettings).mockRejectedValue(new Error('batch failed'));

      await useStore.getState().checkProjectHasSettings(['/proj']);

      // Should not throw; results stay as-is
      expect(useStore.getState().projectHasSettings).toEqual({});
      // Expected logger.error call — clear spy so afterEach check passes
      vi.mocked(console.error).mockClear();
    });
  });

  describe('removeClaudeSetting', () => {
    it('calls removeSetting API and refreshes config', async () => {
      const updatedConfig = {
        user: { level: 'user', path: '~/.claude/settings.json', data: {}, exists: true },
        local: { level: 'local', path: '', data: {}, exists: false },
        managed: { level: 'managed', path: '', data: {}, exists: false },
        merged: {},
        resolved: [],
      };
      vi.mocked(api.claudeConfig.removeSetting).mockResolvedValue(updatedConfig as never);

      await useStore.getState().removeClaudeSetting('user', ['model']);

      expect(api.claudeConfig.removeSetting).toHaveBeenCalledWith('user', ['model']);
      expect(useStore.getState().claudeGlobalConfig).toEqual(updatedConfig);
    });

    it('sets error state on failure', async () => {
      vi.mocked(api.claudeConfig.removeSetting).mockRejectedValue(new Error('remove failed'));

      await useStore.getState().removeClaudeSetting('user', ['model']);

      expect(useStore.getState().claudeConfigError).toBe('remove failed');
      vi.mocked(console.error).mockClear();
    });
  });

  describe('moveClaudeSetting', () => {
    it('calls moveSetting API with correct params', async () => {
      const updatedConfig = {
        user: { level: 'user', path: '~/.claude/settings.json', data: {}, exists: true },
        local: { level: 'local', path: '', data: { model: 'opus' }, exists: true },
        managed: { level: 'managed', path: '', data: {}, exists: false },
        merged: { model: 'opus' },
        resolved: [{ key: 'model', value: 'opus', level: 'local' }],
      };
      vi.mocked(api.claudeConfig.moveSetting).mockResolvedValue(updatedConfig as never);

      await useStore.getState().moveClaudeSetting('user', 'local', ['model'], true);

      expect(api.claudeConfig.moveSetting).toHaveBeenCalledWith('user', 'local', ['model'], true);
      expect(useStore.getState().claudeGlobalConfig).toEqual(updatedConfig);
    });

    it('sets error state on failure', async () => {
      vi.mocked(api.claudeConfig.moveSetting).mockRejectedValue(new Error('move failed'));

      await useStore.getState().moveClaudeSetting('user', 'local', ['model'], false);

      expect(useStore.getState().claudeConfigError).toBe('move failed');
      vi.mocked(console.error).mockClear();
    });
  });

  describe('selectClaudeProject', () => {
    it('sets selectedClaudeProjectPath', () => {
      expect(useStore.getState().selectedClaudeProjectPath).toBeNull();

      useStore.getState().selectClaudeProject('/my/project');

      expect(useStore.getState().selectedClaudeProjectPath).toBe('/my/project');
    });

    it('clears selectedClaudeProjectPath with null', () => {
      useStore.getState().selectClaudeProject('/my/project');
      useStore.getState().selectClaudeProject(null);

      expect(useStore.getState().selectedClaudeProjectPath).toBeNull();
    });
  });
});
