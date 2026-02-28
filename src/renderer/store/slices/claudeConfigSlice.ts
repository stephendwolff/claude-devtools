/**
 * Claude Config slice - manages Claude Code's own settings state and actions.
 *
 * Reads/writes Claude Code settings files (~/.claude/settings.json, .claude/settings.json, etc.)
 * via the claudeConfig API namespace exposed through the preload bridge.
 */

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

// =============================================================================
// Slice Interface
// =============================================================================

export interface ClaudeConfigSlice {
  // State
  claudeVersion: ClaudeVersionInfo | null;
  claudeGlobalConfig: ClaudeGlobalConfig | null;
  claudeProjectConfigs: Record<string, ClaudeProjectConfig>;
  claudeValidationResults: ClaudeConfigValidationResult[];
  claudeConfigLoading: boolean;
  claudeConfigError: string | null;
  projectHasSettings: Record<string, boolean>;
  selectedClaudeProjectPath: string | null;

  // Actions
  selectClaudeProject: (path: string | null) => void;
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
  removeClaudeSetting: (level: 'user' | 'local', keyPath: string[]) => Promise<void>;
  moveClaudeSetting: (
    sourceLevel: string,
    targetLevel: 'user' | 'local',
    keyPath: string[],
    removeFromSource: boolean
  ) => Promise<void>;
}

// =============================================================================
// Slice Creator
// =============================================================================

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
  selectedClaudeProjectPath: null,

  // Select a project for config viewing (null = global view)
  selectClaudeProject: (path: string | null) => {
    set({ selectedClaudeProjectPath: path });
  },

  // Fetch Claude Code version info
  fetchClaudeVersion: async () => {
    try {
      const version = await api.claudeConfig.getVersion();
      set({ claudeVersion: version });
    } catch (error) {
      logger.error('Failed to fetch Claude version:', error);
    }
  },

  // Fetch global config (user + local + managed, merged)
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

  // Fetch project-scoped config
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

  // Update a global setting (user or local level)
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

  // Update a project-scoped setting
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

  // Validate config data against schema
  validateClaudeConfig: async (data, level, sourcePath) => {
    try {
      const results = await api.claudeConfig.validate(data, level, sourcePath);
      set({ claudeValidationResults: results });
    } catch (error) {
      logger.error('Failed to validate config:', error);
    }
  },

  // Batch check which projects have .claude/settings.json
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

  // Remove a setting from a global-level file
  removeClaudeSetting: async (level, keyPath) => {
    try {
      const updated = await api.claudeConfig.removeSetting(level, keyPath);
      set({ claudeGlobalConfig: updated });
    } catch (error) {
      logger.error('Failed to remove setting:', error);
      set({
        claudeConfigError: error instanceof Error ? error.message : 'Failed to remove setting',
      });
    }
  },

  // Move/copy a setting between layers
  moveClaudeSetting: async (sourceLevel, targetLevel, keyPath, removeFromSource) => {
    try {
      const updated = await api.claudeConfig.moveSetting(
        sourceLevel,
        targetLevel,
        keyPath,
        removeFromSource
      );
      set({ claudeGlobalConfig: updated });
    } catch (error) {
      logger.error('Failed to move setting:', error);
      set({
        claudeConfigError: error instanceof Error ? error.message : 'Failed to move setting',
      });
    }
  },
});
