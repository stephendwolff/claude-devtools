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
  ipc.handle('claude-config:get-version', () => {
    try {
      return { success: true, data: manager.getVersion() };
    } catch (error) {
      logger.error('Failed to get Claude version:', error);
      return { success: false, error: String(error) };
    }
  });

  ipc.handle('claude-config:get-global', () => {
    try {
      return { success: true, data: manager.getGlobalConfig() };
    } catch (error) {
      logger.error('Failed to get global config:', error);
      return { success: false, error: String(error) };
    }
  });

  ipc.handle('claude-config:get-project', (_event, projectPath: string) => {
    try {
      return { success: true, data: manager.getProjectConfig(projectPath) };
    } catch (error) {
      logger.error('Failed to get project config:', error);
      return { success: false, error: String(error) };
    }
  });

  ipc.handle(
    'claude-config:update-global',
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
    'claude-config:update-project',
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
    'claude-config:validate',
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

  ipc.handle('claude-config:has-settings', (_event, projectPaths: string[]) => {
    try {
      return { success: true, data: manager.hasProjectSettings(projectPaths) };
    } catch (error) {
      logger.error('Failed to check project settings:', error);
      return { success: false, error: String(error) };
    }
  });

  ipc.handle(
    'claude-config:remove-setting',
    (_event, level: 'user' | 'local', keyPath: string[]) => {
      try {
        return { success: true, data: manager.removeSetting(level, keyPath) };
      } catch (error) {
        logger.error('Failed to remove setting:', error);
        return { success: false, error: String(error) };
      }
    }
  );

  ipc.handle(
    'claude-config:move-setting',
    (
      _event,
      sourceLevel: string,
      targetLevel: 'user' | 'local',
      keyPath: string[],
      removeFromSource: boolean
    ) => {
      try {
        return {
          success: true,
          data: manager.moveSetting(
            sourceLevel as ClaudeConfigLevel,
            targetLevel,
            keyPath,
            removeFromSource
          ),
        };
      } catch (error) {
        logger.error('Failed to move setting:', error);
        return { success: false, error: String(error) };
      }
    }
  );

  logger.info('Claude config handlers registered');
}

export function removeClaudeConfigHandlers(ipc: IpcMain): void {
  ipc.removeHandler('claude-config:get-version');
  ipc.removeHandler('claude-config:get-global');
  ipc.removeHandler('claude-config:get-project');
  ipc.removeHandler('claude-config:update-global');
  ipc.removeHandler('claude-config:update-project');
  ipc.removeHandler('claude-config:validate');
  ipc.removeHandler('claude-config:has-settings');
  ipc.removeHandler('claude-config:remove-setting');
  ipc.removeHandler('claude-config:move-setting');
  logger.info('Claude config handlers removed');
}
