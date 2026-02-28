# Per-Project Settings View — Design Document

## Problem

The Claude Config GUI shows global settings but has no way to view or edit project-level settings (`.claude/settings.json`). The dashboard already shows gear icons on projects that have config files, and clicking them opens the Claude Config tab — but the tab only renders the global view. The backend plumbing exists (`getProjectConfig`, `updateProjectConfig`, IPC channels, store state) but the renderer never uses it.

## Solution

Add a project mode to `ClaudeConfigSection`. When a project is selected from the dashboard, the same settings form renders with project-scoped data, green source badges for project-level settings, inherited global values shown dimmed, and edits writing to the project's `.claude/settings.json`.

## Store Changes

Add to `claudeConfigSlice`:
- `selectedClaudeProjectPath: string | null` — tracks which project is being viewed
- `selectClaudeProject(path: string | null)` — sets/clears the selection

Dashboard's `onSettingsClick` calls `selectClaudeProject(repoPath)` before the existing `openSettingsTab('claude-config')` + `fetchClaudeProjectConfig(repoPath)`.

## ClaudeConfigSection Project Mode

When `selectedClaudeProjectPath` is set and `claudeProjectConfigs[path]` exists:

### Header
- Project name (last segment of path)
- "Back to Global" button that clears `selectedClaudeProjectPath`
- Git notice: *"Project settings are in `.claude/settings.json` — changes will appear in git."*

### Data Sourcing
- Merge project data over inherited global merged data
- Build resolved list: project-level keys get `level: 'project'` (green badge); inherited keys keep their original level badge but render dimmed (reduced opacity)

### Editing
- Changes write via `updateClaudeProjectSetting(projectPath, keyPath, value)`
- Inherited settings are read-only in project view

### Source Badges
- Project-level settings: interactive `SourceBadgePopover` with project-aware actions
- Inherited settings: plain `SourceBadge`, non-interactive, dimmed

### Layer Management
- Not shown in project view (global-only concept)

## Navigation Flow

1. Dashboard gear icon → `selectClaudeProject(path)` + `openSettingsTab('claude-config')` + `fetchClaudeProjectConfig(path)`
2. ClaudeConfigSection detects `selectedClaudeProjectPath` → renders project view
3. "Back to Global" clears selection → returns to global view
4. Navigating directly to Claude Config tab shows global view (no project selected)
