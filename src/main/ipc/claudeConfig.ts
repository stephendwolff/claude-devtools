/**
 * IPC Handlers for Claude Code's own settings management.
 *
 * Handlers:
 * - claude-config:get-version: Get Claude Code version info
 * - claude-config:get-global: Get global config (user + local + managed)
 * - claude-config:get-project: Get project-level config
 * - claude-config:update-global: Update a global setting
 * - claude-config:update-project: Update a project setting
 * - claude-config:validate: Validate settings data
 * - claude-config:has-settings: Batch check project settings existence
 */

import {
  CLAUDE_CONFIG_GET_GLOBAL,
  CLAUDE_CONFIG_GET_PROJECT,
  CLAUDE_CONFIG_GET_VERSION,
  CLAUDE_CONFIG_HAS_SETTINGS,
  CLAUDE_CONFIG_UPDATE_GLOBAL,
  CLAUDE_CONFIG_UPDATE_PROJECT,
  CLAUDE_CONFIG_VALIDATE,
} from '@preload/constants/ipcChannels';
import { validateClaudeConfig } from '@shared/utils/claudeConfigValidator';
import { createLogger } from '@shared/utils/logger';

import { ClaudeConfigManager } from '../services/infrastructure/ClaudeConfigManager';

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

  logger.info('Claude config handlers registered');
}

export function removeClaudeConfigHandlers(ipc: IpcMain): void {
  ipc.removeHandler(CLAUDE_CONFIG_GET_VERSION);
  ipc.removeHandler(CLAUDE_CONFIG_GET_GLOBAL);
  ipc.removeHandler(CLAUDE_CONFIG_GET_PROJECT);
  ipc.removeHandler(CLAUDE_CONFIG_UPDATE_GLOBAL);
  ipc.removeHandler(CLAUDE_CONFIG_UPDATE_PROJECT);
  ipc.removeHandler(CLAUDE_CONFIG_VALIDATE);
  ipc.removeHandler(CLAUDE_CONFIG_HAS_SETTINGS);
  logger.info('Claude config handlers removed');
}
