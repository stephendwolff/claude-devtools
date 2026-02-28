# Settings Layer Promotion/Demotion Design

## Goal

Add the ability to move or copy Claude Code settings between configuration layers (user, local, project, managed) through the existing settings GUI.

## Problem

Currently, editing a setting always writes to the `user` layer. There's no way to:
- Move a project-specific permission up to the global level
- Copy a user-level setting to the local (machine-specific) file
- Remove a setting from one layer after copying it elsewhere
- See an overview of which settings live in which files

## Architecture

Two-tier interaction model:

1. **SourceBadge popover** for quick single-setting actions (click the colored badge next to any setting)
2. **Bulk Layer Management Panel** for overview and batch operations (accessed via "Manage Layers..." in the popover)

Both are powered by new backend operations (remove, move/copy) and existing `ResolvedSetting` data.

## Design

### 1. Interactive SourceBadge Popover

The existing `SourceBadge` component becomes clickable. A popover menu shows context-aware actions:

| Current Source | Available Actions |
|---|---|
| `user` | Copy to Local, Remove from User |
| `local` | Copy to User, Remove from Local |
| `project` | Copy to User, Copy to Local |
| `managed` | Copy to User, Copy to Local |
| `default` | (no popover) |

Rules:
- "Remove" only available for `user` and `local` (files we fully control)
- Project/Managed sources: "Copy to..." only (project may be in git, managed is admin-controlled)
- Separator, then "Manage Layers..." at the bottom
- Config refreshes after any action

New components:
- `SourceBadgePopover` wraps the existing `SourceBadge` with click handler + popover

### 2. Bulk Layer Management Panel

Replaces the settings form inline when "Manage Layers..." is clicked.

Layout:
- Filter chips by source level (All, User, Local, Project, Managed)
- Table: checkbox, setting key, source badge, value preview
- Only shows non-default settings (ones that actually exist in a file)
- Value preview: strings truncated, arrays show count, objects show key count
- Action bar appears when items selected: "Copy to: [dropdown]" and "Move to: [dropdown]"
- "Move to" only enabled when all selected are from user/local
- "Back to Settings" button returns to normal form

Data source: existing `resolved` array from `ClaudeGlobalConfig`.

New components:
- `LayerManagementPanel` — the table view
- `LayerActionBar` — batch action bar

### 3. Backend Changes

New `ClaudeConfigManager` methods:
- `removeSetting(level: 'user' | 'local', keyPath: string[])` — delete key from file
- `moveSetting(sourceLevel, targetLevel, keyPath, removeFromSource)` — copy to target, optionally remove from source

New IPC channels:
- `claude-config:remove-setting` — remove a key from a specific settings file
- `claude-config:move-setting` — copy + optionally remove

Validation:
- Refuse to remove from managed (read-only) or project (git-tracked)
- Refuse to write to managed
- Create target file if it doesn't exist yet

### 4. State Management

Zustand slice additions:
- `removeClaudeSetting(level, keyPath)` action
- `moveClaudeSetting(sourceLevel, targetLevel, keyPath, removeFromSource)` action

Both call their IPC channel and refresh global config on success.

### 5. Integration

- `ClaudeConfigSection` gets `showLayerPanel` state
- Static `SourceBadge` replaced with `SourceBadgePopover` (wraps existing component)
- `handleSettingChange` unchanged (still writes to 'user' for inline edits)
- Move/copy/remove are separate code paths through the popover and panel

## Scope

**In scope:**
- Badge popover with per-setting actions
- Bulk panel with selection and batch operations
- Move settings up from project/user/local
- Copy from managed/project to user/local

**Out of scope (future):**
- Moving global settings down into specific projects (requires project picker)
- "Apply to all projects" batch operation
- Direct editing of managed settings
