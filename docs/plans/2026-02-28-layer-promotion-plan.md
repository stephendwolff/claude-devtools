# Settings Layer Promotion/Demotion Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add the ability to move/copy Claude Code settings between configuration layers via interactive source badges and a bulk layer management panel.

**Architecture:** Two-tier UI — clickable SourceBadge popover for quick per-setting actions, plus a bulk LayerManagementPanel accessed via "Manage Layers..." in the popover. Both powered by two new backend operations (remove setting, move/copy setting) exposed through new IPC channels, Zustand actions, and preload bridge methods.

**Tech Stack:** React 18, TypeScript, Zustand, Tailwind CSS with CSS variables, Vitest, Electron IPC

---

### Task 1: Backend — `removeSetting` method on ClaudeConfigManager

Add a method to delete a key from a user or local settings file.

**Files:**
- Modify: `src/main/services/infrastructure/ClaudeConfigManager.ts:82-115`
- Test: `test/main/services/infrastructure/ClaudeConfigManager.test.ts`

**Step 1: Write the failing tests**

Add these tests to `test/main/services/infrastructure/ClaudeConfigManager.test.ts` after the `hasProjectSettings` describe block:

```typescript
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
```

**Step 2: Run tests to verify they fail**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm vitest run test/main/services/infrastructure/ClaudeConfigManager.test.ts`
Expected: FAIL with "manager.removeSetting is not a function"

**Step 3: Write the implementation**

Add to `src/main/services/infrastructure/ClaudeConfigManager.ts` after `hasProjectSettings` method (before the `// ── Private helpers` comment):

```typescript
/** Remove a setting from a global-level file (user or local). Cannot remove from managed/project. */
removeSetting(level: 'user' | 'local', keyPath: string[]): ClaudeGlobalConfig {
  const filePath =
    level === 'user'
      ? path.join(this.claudeDir, 'settings.json')
      : path.join(this.claudeDir, 'settings.local.json');

  if (!fs.existsSync(filePath)) {
    return this.getGlobalConfig();
  }

  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
  } catch {
    return this.getGlobalConfig();
  }

  // Navigate to parent and delete the key
  let current: Record<string, unknown> = data;
  for (let i = 0; i < keyPath.length - 1; i++) {
    const key = keyPath[i];
    if (typeof current[key] !== 'object' || current[key] === null) {
      return this.getGlobalConfig(); // path doesn't exist, nothing to remove
    }
    current = current[key] as Record<string, unknown>;
  }
  delete current[keyPath[keyPath.length - 1]];

  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  return this.getGlobalConfig();
}
```

**Step 4: Run tests to verify they pass**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm vitest run test/main/services/infrastructure/ClaudeConfigManager.test.ts`
Expected: PASS (all existing + 4 new tests)

**Step 5: Commit**

```bash
cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui
git add src/main/services/infrastructure/ClaudeConfigManager.ts test/main/services/infrastructure/ClaudeConfigManager.test.ts
git commit -m "feat: add removeSetting method to ClaudeConfigManager"
```

---

### Task 2: Backend — `moveSetting` method on ClaudeConfigManager

Add a method to copy a setting value from one layer file to another, optionally removing from source.

**Files:**
- Modify: `src/main/services/infrastructure/ClaudeConfigManager.ts`
- Test: `test/main/services/infrastructure/ClaudeConfigManager.test.ts`

**Step 1: Write the failing tests**

Add after the `removeSetting` describe block:

```typescript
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
```

**Step 2: Run tests to verify they fail**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm vitest run test/main/services/infrastructure/ClaudeConfigManager.test.ts`
Expected: FAIL with "manager.moveSetting is not a function"

**Step 3: Write the implementation**

Add to `src/main/services/infrastructure/ClaudeConfigManager.ts` after the `removeSetting` method:

```typescript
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
  this.writeSettingToFile(
    this.getFilePathForLevel(targetLevel)!,
    keyPath,
    value
  );

  // Optionally remove from source (only user/local)
  if (removeFromSource && (sourceLevel === 'user' || sourceLevel === 'local')) {
    this.removeKeyFromFile(sourceFile, keyPath);
  }

  return this.getGlobalConfig();
}
```

Also add these two private helpers before the existing `readSettingsFile` private method:

```typescript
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
  if (!fs.existsSync(filePath)) return;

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
```

Then refactor `removeSetting` to use `removeKeyFromFile`:

```typescript
removeSetting(level: 'user' | 'local', keyPath: string[]): ClaudeGlobalConfig {
  const filePath = this.getFilePathForLevel(level);
  if (!filePath || !fs.existsSync(filePath)) {
    return this.getGlobalConfig();
  }
  this.removeKeyFromFile(filePath, keyPath);
  return this.getGlobalConfig();
}
```

**Step 4: Run tests to verify they pass**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm vitest run test/main/services/infrastructure/ClaudeConfigManager.test.ts`
Expected: PASS (all tests including new moveSetting tests)

**Step 5: Commit**

```bash
cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui
git add src/main/services/infrastructure/ClaudeConfigManager.ts test/main/services/infrastructure/ClaudeConfigManager.test.ts
git commit -m "feat: add moveSetting method to ClaudeConfigManager"
```

---

### Task 3: IPC channels, preload bridge, and API types

Wire the two new operations through the full IPC pipeline: channel constants → IPC handlers → preload bridge → API type → browser fallback → test mock.

**Files:**
- Modify: `src/preload/constants/ipcChannels.ts:178-201`
- Modify: `src/main/ipc/claudeConfig.ts`
- Modify: `src/preload/index.ts:331-368`
- Modify: `src/shared/types/api.ts:162-182`
- Modify: `src/renderer/api/httpClient.ts:473-511`
- Modify: `test/mocks/electronAPI.ts:56-64`

**Step 1: Add channel constants**

In `src/preload/constants/ipcChannels.ts`, add after the `CLAUDE_CONFIG_HAS_SETTINGS` line (line 201):

```typescript
/** Remove a setting from a global-level file */
export const CLAUDE_CONFIG_REMOVE_SETTING = 'claude-config:remove-setting';

/** Move/copy a setting between layers */
export const CLAUDE_CONFIG_MOVE_SETTING = 'claude-config:move-setting';
```

**Step 2: Add IPC handlers**

In `src/main/ipc/claudeConfig.ts`, add two new handlers inside `registerClaudeConfigHandlers` before the closing `logger.info` call (before line 104). **Important: use inline string literals, not imported constants** (lint rule `boundaries/element-types` blocks main→preload imports):

```typescript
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
```

Also add the two `removeHandler` calls in `removeClaudeConfigHandlers` (before the `logger.info` call):

```typescript
ipc.removeHandler('claude-config:remove-setting');
ipc.removeHandler('claude-config:move-setting');
```

Update the JSDoc comment at the top to list the new handlers.

**Step 3: Add preload bridge methods**

In `src/preload/index.ts`, add inside the `claudeConfig:` object (after the `hasSettings` method, before the closing `},`):

```typescript
removeSetting: (
  level: 'user' | 'local',
  keyPath: string[]
): Promise<ClaudeGlobalConfig> =>
  invokeIpcWithResult<ClaudeGlobalConfig>(CLAUDE_CONFIG_REMOVE_SETTING, level, keyPath),
moveSetting: (
  sourceLevel: string,
  targetLevel: 'user' | 'local',
  keyPath: string[],
  removeFromSource: boolean
): Promise<ClaudeGlobalConfig> =>
  invokeIpcWithResult<ClaudeGlobalConfig>(
    CLAUDE_CONFIG_MOVE_SETTING,
    sourceLevel,
    targetLevel,
    keyPath,
    removeFromSource
  ),
```

Add imports for the new channel constants at the top of the file (they should be alongside the existing `CLAUDE_CONFIG_*` imports):

```typescript
import {
  CLAUDE_CONFIG_REMOVE_SETTING,
  CLAUDE_CONFIG_MOVE_SETTING,
} from './constants/ipcChannels';
```

**Step 4: Update ClaudeConfigAPI type**

In `src/shared/types/api.ts`, add to the `ClaudeConfigAPI` interface (after `hasSettings`):

```typescript
removeSetting: (
  level: 'user' | 'local',
  keyPath: string[]
) => Promise<ClaudeGlobalConfig>;
moveSetting: (
  sourceLevel: string,
  targetLevel: 'user' | 'local',
  keyPath: string[],
  removeFromSource: boolean
) => Promise<ClaudeGlobalConfig>;
```

**Step 5: Add browser fallbacks**

In `src/renderer/api/httpClient.ts`, add inside the `claudeConfig` object (after `hasSettings`):

```typescript
removeSetting: async (
  _level: 'user' | 'local',
  _keyPath: string[]
): Promise<ClaudeGlobalConfig> => {
  console.warn('[HttpAPIClient] claudeConfig.removeSetting is not available in browser mode');
  return await this.claudeConfig.getGlobal();
},
moveSetting: async (
  _sourceLevel: string,
  _targetLevel: 'user' | 'local',
  _keyPath: string[],
  _removeFromSource: boolean
): Promise<ClaudeGlobalConfig> => {
  console.warn('[HttpAPIClient] claudeConfig.moveSetting is not available in browser mode');
  return await this.claudeConfig.getGlobal();
},
```

**Step 6: Update test mock**

In `test/mocks/electronAPI.ts`, add to the `claudeConfig` object in both the interface and the `createMockElectronAPI` function:

Interface (after `hasSettings`):
```typescript
removeSetting: ReturnType<typeof vi.fn>;
moveSetting: ReturnType<typeof vi.fn>;
```

Factory (after `hasSettings: vi.fn().mockResolvedValue({}),`):
```typescript
removeSetting: vi.fn().mockResolvedValue({
  user: { level: 'user', path: '~/.claude/settings.json', data: {}, exists: false },
  local: { level: 'local', path: '~/.claude/settings.local.json', data: {}, exists: false },
  managed: { level: 'managed', path: '~/.claude/managed-settings.json', data: {}, exists: false },
  merged: {},
  resolved: [],
}),
moveSetting: vi.fn().mockResolvedValue({
  user: { level: 'user', path: '~/.claude/settings.json', data: {}, exists: false },
  local: { level: 'local', path: '~/.claude/settings.local.json', data: {}, exists: false },
  managed: { level: 'managed', path: '~/.claude/managed-settings.json', data: {}, exists: false },
  merged: {},
  resolved: [],
}),
```

**Step 7: Run full test suite to verify nothing is broken**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm vitest run`
Expected: All tests PASS

**Step 8: Run typecheck**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm typecheck`
Expected: No type errors

**Step 9: Commit**

```bash
cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui
git add src/preload/constants/ipcChannels.ts src/main/ipc/claudeConfig.ts src/preload/index.ts src/shared/types/api.ts src/renderer/api/httpClient.ts test/mocks/electronAPI.ts
git commit -m "feat: add IPC channels for remove-setting and move-setting operations"
```

---

### Task 4: Zustand store — new actions for remove and move

Add `removeClaudeSetting` and `moveClaudeSetting` actions to the existing claudeConfig slice.

**Files:**
- Modify: `src/renderer/store/slices/claudeConfigSlice.ts`
- Modify: `test/renderer/store/claudeConfigSlice.test.ts`

**Step 1: Write the failing tests**

Add to `test/renderer/store/claudeConfigSlice.test.ts`, add the new mock methods to the vi.mock block at the top (after `hasSettings: vi.fn(),`):

```typescript
removeSetting: vi.fn(),
moveSetting: vi.fn(),
```

Then add two new describe blocks after the `checkProjectHasSettings` describe:

```typescript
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
```

**Step 2: Run tests to verify they fail**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm vitest run test/renderer/store/claudeConfigSlice.test.ts`
Expected: FAIL with "useStore.getState().removeClaudeSetting is not a function"

**Step 3: Write the implementation**

In `src/renderer/store/slices/claudeConfigSlice.ts`:

Add to the `ClaudeConfigSlice` interface (after `checkProjectHasSettings`):

```typescript
removeClaudeSetting: (level: 'user' | 'local', keyPath: string[]) => Promise<void>;
moveClaudeSetting: (
  sourceLevel: string,
  targetLevel: 'user' | 'local',
  keyPath: string[],
  removeFromSource: boolean
) => Promise<void>;
```

Add the implementations in the slice creator (after `checkProjectHasSettings` action, before the closing `});`):

```typescript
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
```

**Step 4: Run tests to verify they pass**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm vitest run test/renderer/store/claudeConfigSlice.test.ts`
Expected: PASS (all 18 existing + 4 new tests)

**Step 5: Commit**

```bash
cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui
git add src/renderer/store/slices/claudeConfigSlice.ts test/renderer/store/claudeConfigSlice.test.ts
git commit -m "feat: add removeClaudeSetting and moveClaudeSetting store actions"
```

---

### Task 5: SourceBadgePopover component

Create an interactive wrapper around SourceBadge that shows a popover menu with context-aware layer actions when clicked.

**Files:**
- Create: `src/renderer/components/settings/components/SourceBadgePopover.tsx`
- Modify: `src/renderer/components/settings/components/SourceBadge.tsx` (export BADGE_STYLES)

**Step 1: Export BADGE_STYLES from SourceBadge**

In `src/renderer/components/settings/components/SourceBadge.tsx`, change `const BADGE_STYLES` to `export const BADGE_STYLES` (the popover needs the same color scheme).

**Step 2: Create SourceBadgePopover component**

Create `src/renderer/components/settings/components/SourceBadgePopover.tsx`:

```tsx
/**
 * SourceBadgePopover - Interactive source badge with popover menu for layer operations.
 *
 * Click the badge to see context-aware actions:
 * - user: Copy to Local, Remove from User
 * - local: Copy to User, Remove from Local
 * - project: Copy to User, Copy to Local
 * - managed: Copy to User, Copy to Local
 * - default: no popover (nothing to move)
 *
 * Also includes "Manage Layers..." to open the bulk panel.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { ArrowRightLeft, Copy, Layers, Trash2 } from 'lucide-react';

import { SourceBadge } from './SourceBadge';

import type { ClaudeConfigLevel } from '@shared/types/claudeConfig';

interface LayerAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  targetLevel?: 'user' | 'local';
  isRemove?: boolean;
  isSeparator?: boolean;
  isManageLayers?: boolean;
}

function getActionsForLevel(level: ClaudeConfigLevel): LayerAction[] {
  const iconSize = 'size-3';

  switch (level) {
    case 'user':
      return [
        {
          id: 'copy-to-local',
          label: 'Copy to Local',
          icon: <Copy className={iconSize} />,
          targetLevel: 'local',
        },
        {
          id: 'remove-from-user',
          label: 'Remove from User',
          icon: <Trash2 className={iconSize} />,
          isRemove: true,
        },
        { id: 'sep', label: '', icon: null, isSeparator: true },
        {
          id: 'manage-layers',
          label: 'Manage Layers...',
          icon: <Layers className={iconSize} />,
          isManageLayers: true,
        },
      ];
    case 'local':
      return [
        {
          id: 'copy-to-user',
          label: 'Copy to User',
          icon: <Copy className={iconSize} />,
          targetLevel: 'user',
        },
        {
          id: 'remove-from-local',
          label: 'Remove from Local',
          icon: <Trash2 className={iconSize} />,
          isRemove: true,
        },
        { id: 'sep', label: '', icon: null, isSeparator: true },
        {
          id: 'manage-layers',
          label: 'Manage Layers...',
          icon: <Layers className={iconSize} />,
          isManageLayers: true,
        },
      ];
    case 'project':
      return [
        {
          id: 'copy-to-user',
          label: 'Copy to User',
          icon: <Copy className={iconSize} />,
          targetLevel: 'user',
        },
        {
          id: 'copy-to-local',
          label: 'Copy to Local',
          icon: <Copy className={iconSize} />,
          targetLevel: 'local',
        },
        { id: 'sep', label: '', icon: null, isSeparator: true },
        {
          id: 'manage-layers',
          label: 'Manage Layers...',
          icon: <Layers className={iconSize} />,
          isManageLayers: true,
        },
      ];
    case 'managed':
      return [
        {
          id: 'copy-to-user',
          label: 'Copy to User',
          icon: <Copy className={iconSize} />,
          targetLevel: 'user',
        },
        {
          id: 'copy-to-local',
          label: 'Copy to Local',
          icon: <Copy className={iconSize} />,
          targetLevel: 'local',
        },
        { id: 'sep', label: '', icon: null, isSeparator: true },
        {
          id: 'manage-layers',
          label: 'Manage Layers...',
          icon: <Layers className={iconSize} />,
          isManageLayers: true,
        },
      ];
    default:
      return [];
  }
}

interface SourceBadgePopoverProps {
  readonly level: ClaudeConfigLevel;
  readonly settingKey: string;
  readonly onCopyTo: (settingKey: string, targetLevel: 'user' | 'local') => void;
  readonly onRemove: (settingKey: string) => void;
  readonly onManageLayers: () => void;
}

export const SourceBadgePopover = ({
  level,
  settingKey,
  onCopyTo,
  onRemove,
  onManageLayers,
}: SourceBadgePopoverProps): React.JSX.Element | null => {
  const [open, setOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent): void => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handleEscape = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open]);

  const actions = getActionsForLevel(level);
  if (actions.length === 0) return <SourceBadge level={level} />;

  const handleAction = useCallback(
    (action: LayerAction) => {
      setOpen(false);
      if (action.isManageLayers) {
        onManageLayers();
      } else if (action.isRemove) {
        onRemove(settingKey);
      } else if (action.targetLevel) {
        onCopyTo(settingKey, action.targetLevel);
      }
    },
    [settingKey, onCopyTo, onRemove, onManageLayers]
  );

  return (
    <div className="relative inline-flex" ref={popoverRef}>
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="cursor-pointer transition-opacity hover:opacity-80"
        title="Click to manage this setting's layer"
      >
        <SourceBadge level={level} />
      </button>

      {open && (
        <div
          className="absolute left-0 top-full z-50 mt-1 min-w-[180px] rounded-md py-1 shadow-lg"
          style={{
            backgroundColor: 'var(--color-surface-overlay)',
            border: '1px solid var(--color-border-emphasis)',
          }}
        >
          {actions.map((action) => {
            if (action.isSeparator) {
              return (
                <div
                  key={action.id}
                  className="mx-2 my-1"
                  style={{ borderTop: '1px solid var(--color-border)' }}
                />
              );
            }

            return (
              <button
                key={action.id}
                onClick={() => handleAction(action)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors"
                style={{ color: action.isRemove ? '#ef4444' : 'var(--color-text-secondary)' }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLElement).style.backgroundColor =
                    'var(--color-surface-raised)';
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
                }}
              >
                {action.icon}
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
```

**Step 3: Run typecheck**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm typecheck`
Expected: No type errors

**Step 4: Commit**

```bash
cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui
git add src/renderer/components/settings/components/SourceBadge.tsx src/renderer/components/settings/components/SourceBadgePopover.tsx
git commit -m "feat: add SourceBadgePopover with context-aware layer actions"
```

---

### Task 6: LayerManagementPanel component

Create the bulk layer management panel with filters, selection, and batch actions.

**Files:**
- Create: `src/renderer/components/settings/components/LayerManagementPanel.tsx`

**Step 1: Create the component**

Create `src/renderer/components/settings/components/LayerManagementPanel.tsx`:

```tsx
/**
 * LayerManagementPanel - Bulk management of settings across configuration layers.
 *
 * Shows all non-default settings in a table with:
 * - Filter chips by source level (All, User, Local, Project, Managed)
 * - Checkboxes for batch selection
 * - Value preview (truncated)
 * - Batch action bar: "Copy to" and "Move to" dropdowns
 */

import { useCallback, useMemo, useState } from 'react';

import { ArrowLeft, ArrowRightLeft, Copy } from 'lucide-react';

import { SourceBadge } from './SourceBadge';

import type { ClaudeConfigLevel, ResolvedSetting } from '@shared/types/claudeConfig';

// ── Value preview helper ─────────────────────────────────────────────────────

function formatValuePreview(value: unknown): string {
  if (typeof value === 'string') {
    return value.length > 40 ? `"${value.slice(0, 37)}..."` : `"${value}"`;
  }
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return `[${String(value.length)} items]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    return `{${String(keys.length)} keys}`;
  }
  return String(value);
}

// ── Filter chip ──────────────────────────────────────────────────────────────

interface FilterChipProps {
  readonly label: string;
  readonly active: boolean;
  readonly onClick: () => void;
}

const FilterChip = ({ label, active, onClick }: FilterChipProps): React.JSX.Element => (
  <button
    onClick={onClick}
    className="rounded-full px-3 py-1 text-xs font-medium transition-colors"
    style={{
      backgroundColor: active ? 'var(--color-surface-raised)' : 'transparent',
      color: active ? 'var(--color-text)' : 'var(--color-text-muted)',
      border: `1px solid ${active ? 'var(--color-border-emphasis)' : 'var(--color-border)'}`,
    }}
  >
    {label}
  </button>
);

// ── Main panel ───────────────────────────────────────────────────────────────

interface LayerManagementPanelProps {
  readonly resolved: ResolvedSetting[];
  readonly onBack: () => void;
  readonly onCopyTo: (settingKey: string, targetLevel: 'user' | 'local') => void;
  readonly onMoveTo: (
    settingKey: string,
    sourceLevel: ClaudeConfigLevel,
    targetLevel: 'user' | 'local'
  ) => void;
  readonly onRemove: (settingKey: string, sourceLevel: 'user' | 'local') => void;
}

type FilterLevel = 'all' | ClaudeConfigLevel;

export const LayerManagementPanel = ({
  resolved,
  onBack,
  onCopyTo,
  onMoveTo,
  onRemove,
}: LayerManagementPanelProps): React.JSX.Element => {
  const [filter, setFilter] = useState<FilterLevel>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchTarget, setBatchTarget] = useState<'user' | 'local'>('user');

  // Only show settings that are not default (actually exist in a file)
  const nonDefaultSettings = useMemo(
    () => resolved.filter((s) => s.level !== 'default'),
    [resolved]
  );

  // Apply filter
  const filteredSettings = useMemo(
    () =>
      filter === 'all' ? nonDefaultSettings : nonDefaultSettings.filter((s) => s.level === filter),
    [nonDefaultSettings, filter]
  );

  // Available filter levels (only show chips for levels that have settings)
  const availableLevels = useMemo(() => {
    const levels = new Set(nonDefaultSettings.map((s) => s.level));
    return ['all', ...Array.from(levels)] as FilterLevel[];
  }, [nonDefaultSettings]);

  // Can all selected items be "moved" (only user/local can be removed from source)?
  const canMoveSelected = useMemo(() => {
    if (selected.size === 0) return false;
    return Array.from(selected).every((key) => {
      const setting = nonDefaultSettings.find((s) => s.key === key);
      return setting && (setting.level === 'user' || setting.level === 'local');
    });
  }, [selected, nonDefaultSettings]);

  const toggleSelect = useCallback((key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    if (selected.size === filteredSettings.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filteredSettings.map((s) => s.key)));
    }
  }, [selected.size, filteredSettings]);

  const handleBatchCopy = useCallback(() => {
    for (const key of selected) {
      onCopyTo(key, batchTarget);
    }
    setSelected(new Set());
  }, [selected, batchTarget, onCopyTo]);

  const handleBatchMove = useCallback(() => {
    for (const key of selected) {
      const setting = nonDefaultSettings.find((s) => s.key === key);
      if (setting && (setting.level === 'user' || setting.level === 'local')) {
        onMoveTo(key, setting.level, batchTarget);
      }
    }
    setSelected(new Set());
  }, [selected, batchTarget, nonDefaultSettings, onMoveTo]);

  const filterLabel = (level: FilterLevel): string => {
    if (level === 'all') return 'All';
    if (level === 'user') return 'User';
    if (level === 'local') return 'Local';
    if (level === 'project') return 'Project';
    if (level === 'managed') return 'Managed';
    return level;
  };

  return (
    <div>
      {/* Header */}
      <div className="mb-4 flex items-center gap-3">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs transition-opacity hover:opacity-80"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          <ArrowLeft className="size-3.5" />
          Back to Settings
        </button>
        <span className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
          Layer Management
        </span>
      </div>

      {/* Filter chips */}
      <div className="mb-4 flex flex-wrap gap-2">
        {availableLevels.map((level) => (
          <FilterChip
            key={level}
            label={filterLabel(level)}
            active={filter === level}
            onClick={() => setFilter(level)}
          />
        ))}
      </div>

      {/* Table */}
      {filteredSettings.length === 0 ? (
        <p className="py-4 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
          No settings found for this filter.
        </p>
      ) : (
        <div
          className="overflow-hidden rounded-md"
          style={{ border: '1px solid var(--color-border)' }}
        >
          {/* Table header */}
          <div
            className="flex items-center gap-3 px-3 py-2 text-[10px] font-medium uppercase tracking-wider"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text-muted)',
              borderBottom: '1px solid var(--color-border)',
            }}
          >
            <input
              type="checkbox"
              checked={selected.size === filteredSettings.length && filteredSettings.length > 0}
              onChange={toggleAll}
              className="size-3.5 accent-blue-500"
            />
            <span className="flex-1">Setting</span>
            <span className="w-20">Source</span>
            <span className="w-40">Value</span>
          </div>

          {/* Table rows */}
          {filteredSettings.map((setting) => (
            <div
              key={setting.key}
              className="flex items-center gap-3 px-3 py-2 transition-colors"
              style={{
                borderBottom: '1px solid var(--color-border-subtle)',
                backgroundColor: selected.has(setting.key)
                  ? 'rgba(96, 165, 250, 0.05)'
                  : 'transparent',
              }}
              onMouseEnter={(e) => {
                if (!selected.has(setting.key)) {
                  (e.currentTarget as HTMLElement).style.backgroundColor =
                    'var(--color-surface-raised)';
                }
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.backgroundColor = selected.has(setting.key)
                  ? 'rgba(96, 165, 250, 0.05)'
                  : 'transparent';
              }}
            >
              <input
                type="checkbox"
                checked={selected.has(setting.key)}
                onChange={() => toggleSelect(setting.key)}
                className="size-3.5 accent-blue-500"
              />
              <span
                className="flex-1 truncate font-mono text-xs"
                style={{ color: 'var(--color-text)' }}
              >
                {setting.key}
              </span>
              <span className="w-20">
                <SourceBadge level={setting.level} />
              </span>
              <span
                className="w-40 truncate text-xs"
                style={{ color: 'var(--color-text-muted)' }}
                title={JSON.stringify(setting.value)}
              >
                {formatValuePreview(setting.value)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Batch action bar */}
      {selected.size > 0 && (
        <div
          className="mt-4 flex items-center gap-3 rounded-md px-4 py-3"
          style={{
            backgroundColor: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border-emphasis)',
          }}
        >
          <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
            {String(selected.size)} selected
          </span>

          <div className="flex items-center gap-2">
            <select
              value={batchTarget}
              onChange={(e) => setBatchTarget(e.target.value as 'user' | 'local')}
              className="rounded px-2 py-1 text-xs outline-none"
              style={{
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text)',
                border: '1px solid var(--color-border)',
              }}
            >
              <option value="user">User</option>
              <option value="local">Local</option>
            </select>

            <button
              onClick={handleBatchCopy}
              className="flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-80"
              style={{
                backgroundColor: 'rgba(96, 165, 250, 0.15)',
                color: '#60a5fa',
              }}
            >
              <Copy className="size-3" />
              Copy to
            </button>

            {canMoveSelected && (
              <button
                onClick={handleBatchMove}
                className="flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: 'rgba(251, 146, 60, 0.15)',
                  color: '#fb923c',
                }}
              >
                <ArrowRightLeft className="size-3" />
                Move to
              </button>
            )}
          </div>

          <span className="ml-auto text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
            {canMoveSelected
              ? '"Move" = copy + remove from source'
              : 'Managed/Project settings can only be copied'}
          </span>
        </div>
      )}
    </div>
  );
};
```

**Step 2: Run typecheck**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm typecheck`
Expected: No type errors

**Step 3: Commit**

```bash
cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui
git add src/renderer/components/settings/components/LayerManagementPanel.tsx
git commit -m "feat: add LayerManagementPanel for bulk layer operations"
```

---

### Task 7: Integrate popover and panel into ClaudeConfigSection

Wire the SourceBadgePopover and LayerManagementPanel into the existing settings form, replacing static SourceBadge usages with interactive ones.

**Files:**
- Modify: `src/renderer/components/settings/sections/ClaudeConfigSection.tsx`

**Step 1: Update imports**

Replace the `SourceBadge` import with `SourceBadgePopover`, and add `LayerManagementPanel`:

```typescript
import { SourceBadgePopover } from '../components/SourceBadgePopover';
import { LayerManagementPanel } from '../components/LayerManagementPanel';
```

Keep the `SourceBadge` import too — it's still needed for `string[]`, `object`, and `hooks` field types where the badge is rendered separately from the label.

**Step 2: Add state and actions to ClaudeConfigSection**

Inside the `ClaudeConfigSection` component, after the existing store selectors (around line 107), add:

```typescript
const removeClaudeSetting = useStore((s) => s.removeClaudeSetting);
const moveClaudeSetting = useStore((s) => s.moveClaudeSetting);

// Layer management panel visibility
const [showLayerPanel, setShowLayerPanel] = useState(false);
```

**Step 3: Add handler callbacks**

After the existing `handleSettingChange` callback, add:

```typescript
// Copy a setting value to a target layer (no removal from source)
const handleCopyTo = useCallback(
  (settingKey: string, targetLevel: 'user' | 'local') => {
    const resolvedSetting = resolved.find((r) => r.key === settingKey);
    if (!resolvedSetting) return;
    const keyPath = settingKey.split('.');
    void updateGlobalSetting(targetLevel, keyPath, resolvedSetting.value);
  },
  [resolved, updateGlobalSetting]
);

// Remove a setting from its current layer
const handleRemove = useCallback(
  (settingKey: string) => {
    const resolvedSetting = resolved.find((r) => r.key === settingKey);
    if (!resolvedSetting) return;
    const level = resolvedSetting.level;
    if (level !== 'user' && level !== 'local') return;
    const keyPath = settingKey.split('.');
    void removeClaudeSetting(level, keyPath);
  },
  [resolved, removeClaudeSetting]
);

// Move a setting: copy to target + remove from source
const handleMoveTo = useCallback(
  (settingKey: string, sourceLevel: ClaudeConfigLevel, targetLevel: 'user' | 'local') => {
    const keyPath = settingKey.split('.');
    void moveClaudeSetting(sourceLevel, targetLevel, keyPath, true);
  },
  [moveClaudeSetting]
);
```

**Step 4: Update the render section**

At the top of the return JSX (right after `return (`), add a conditional for the layer panel:

```tsx
if (showLayerPanel) {
  return (
    <LayerManagementPanel
      resolved={resolved}
      onBack={() => setShowLayerPanel(false)}
      onCopyTo={handleCopyTo}
      onMoveTo={handleMoveTo}
      onRemove={handleRemove}
    />
  );
}
```

**Step 5: Replace SourceBadge with SourceBadgePopover in SettingField**

The `SettingField` component needs access to the layer action callbacks. Update its props interface to add:

```typescript
readonly onCopyTo: (settingKey: string, targetLevel: 'user' | 'local') => void;
readonly onRemove: (settingKey: string) => void;
readonly onManageLayers: () => void;
```

Then update the `labelWithBadge` block inside `SettingField` to use the popover:

```tsx
const labelWithBadge = (
  <span className="inline-flex items-center gap-2">
    {label}
    {sourceLevel !== 'default' && (
      <SourceBadgePopover
        level={sourceLevel}
        settingKey={definition.key}
        onCopyTo={onCopyTo}
        onRemove={onRemove}
        onManageLayers={onManageLayers}
      />
    )}
  </span>
);
```

Do the same for the `string[]`, `object`, and `hooks` cases — replace `<SourceBadge level={sourceLevel} />` with `<SourceBadgePopover level={sourceLevel} settingKey={definition.key} onCopyTo={onCopyTo} onRemove={onRemove} onManageLayers={onManageLayers} />`.

**Step 6: Pass callbacks when rendering SettingField**

Update the `SettingField` usage in the sections map:

```tsx
<SettingField
  key={def.key}
  definition={def}
  value={getNestedValue(merged, def.key)}
  sourceLevel={getSourceLevel(def.key, resolved)}
  disabled={isManaged(def.key)}
  onChange={(value) => handleSettingChange(def.key, value)}
  validations={validationsByKey[def.key]}
  onCopyTo={handleCopyTo}
  onRemove={handleRemove}
  onManageLayers={() => setShowLayerPanel(true)}
/>
```

**Step 7: Run typecheck**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm typecheck`
Expected: No type errors

**Step 8: Run full test suite**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm vitest run`
Expected: All tests PASS

**Step 9: Commit**

```bash
cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui
git add src/renderer/components/settings/sections/ClaudeConfigSection.tsx
git commit -m "feat: integrate SourceBadgePopover and LayerManagementPanel into settings"
```

---

### Task 8: Final integration, lint, and quality

Run the full quality pipeline: lint, typecheck, and test. Fix any issues.

**Files:**
- Potentially any of the files modified in tasks 1-7

**Step 1: Run lint**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm lint:fix`
Expected: Auto-fixes applied, check for remaining errors

**Step 2: Run typecheck**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm typecheck`
Expected: No type errors

**Step 3: Run full test suite**

Run: `cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui && pnpm vitest run`
Expected: All tests PASS

**Step 4: Fix any issues found**

Common issues to check:
- `boundaries/element-types` — main process must NOT import from `@preload/*`. Use inline strings for IPC channel names in `src/main/ipc/claudeConfig.ts`.
- `sonarjs/no-nested-template-literals` — Avoid ternaries inside template literals.
- `@typescript-eslint/restrict-template-expressions` — Extract optional chains to variables before using in templates.
- Unused imports flagged by lint.

**Step 5: Commit fixes if any**

```bash
cd /Users/stephen/Documents/Development/_opensource/claude-devtools/.worktrees/claude-config-gui
git add -A
git commit -m "fix: resolve lint and quality issues for layer promotion feature"
```

---

## Summary of All Files Changed

| File | Action | Task |
|------|--------|------|
| `src/main/services/infrastructure/ClaudeConfigManager.ts` | Modify | 1, 2 |
| `test/main/services/infrastructure/ClaudeConfigManager.test.ts` | Modify | 1, 2 |
| `src/preload/constants/ipcChannels.ts` | Modify | 3 |
| `src/main/ipc/claudeConfig.ts` | Modify | 3 |
| `src/preload/index.ts` | Modify | 3 |
| `src/shared/types/api.ts` | Modify | 3 |
| `src/renderer/api/httpClient.ts` | Modify | 3 |
| `test/mocks/electronAPI.ts` | Modify | 3 |
| `src/renderer/store/slices/claudeConfigSlice.ts` | Modify | 4 |
| `test/renderer/store/claudeConfigSlice.test.ts` | Modify | 4 |
| `src/renderer/components/settings/components/SourceBadge.tsx` | Modify | 5 |
| `src/renderer/components/settings/components/SourceBadgePopover.tsx` | Create | 5 |
| `src/renderer/components/settings/components/LayerManagementPanel.tsx` | Create | 6 |
| `src/renderer/components/settings/sections/ClaudeConfigSection.tsx` | Modify | 7 |
