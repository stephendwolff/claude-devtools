# Claude Code Settings GUI — Design Document

## Problem

Claude Code's settings are spread across multiple JSON files at different precedence levels (managed > local > project > global). Users must hand-edit these files and mentally track which level overrides which. This is confusing, error-prone, and offers no visibility into deprecated or invalid settings.

## Solution

A form-based settings editor integrated into claude-devtools that shows a merged view of all Claude Code settings with source-level attribution, inline editing, version display, and automated health checks.

## Entry Points

### 1. Settings Tab → "Claude Config" section

New tab in the existing Settings tab bar (alongside General, Connection, Workspace, Notifications, Advanced). Shows **global + local** settings:

- `~/.claude/settings.json` — Global (blue badge)
- `~/.claude/settings.local.json` — Local (orange badge)
- Managed settings if present — Managed (gray, locked icon)
- Built-in defaults — Default (dim badge)

No project-level settings here; those belong to their projects.

### 2. Dashboard → Project config badges

Each RepositoryCard on the dashboard shows a small icon if the project has `.claude/settings.json`. Clicking it opens the settings editor scoped to that project, showing:

- Project settings (green badge) from `{projectPath}/.claude/settings.json`
- Inherited global/local values shown dimmed underneath
- Note: *"Project settings are in `.claude/settings.json` — changes will appear in git."*

## Version & Health

### Version display

- Main process runs `claude --version` on load, caches result
- Shown as a prominent badge in the editor header: e.g. `Claude Code v1.0.34`
- Warning state if Claude Code isn't found on PATH

### Health checker

Runs in the background when the editor opens. Validates each settings file and produces warnings in three categories:

1. **Deprecated settings** — renamed or removed keys. Yellow warning with suggested fix and one-click "Migrate" button that writes the replacement and removes the old key.
2. **Unknown keys** — don't match the known schema. Subtle info badge: *"Unrecognized setting — may be from a newer Claude Code version."*
3. **Invalid values** — type mismatches, malformed permission patterns, hooks with missing fields. Red error styling inline on the form field.

Health summary appears as a count badge on the tab: e.g. "Claude Config ⚠ 2".

## Form Editor

### Layout

Collapsible section cards using existing `SettingsSectionHeader` pattern. Fields use existing `SettingRow` pattern.

### Sections

- **Permissions** — allow/deny/ask lists, default mode
- **Model** — default model, available models, effort level, thinking
- **Hooks** — PreToolUse, PostToolUse, SessionStart, SessionEnd
- **Plugins** — enabled plugins list
- **Environment** — env vars
- **Advanced** — sandbox, attribution, output style, cleanup, etc.

### Field types

| Setting Type | Control | Example |
|---|---|---|
| Boolean | `SettingsToggle` | `alwaysThinkingEnabled` |
| String | Text input | `model`, `outputStyle` |
| Enum/choice | `SettingsSelect` | `defaultMode`, `effortLevel` |
| String array | Editable list (add/remove chips) | `permissions.allow`, `permissions.deny` |
| Key-value object | Editable key-value pairs | `env`, `enabledPlugins` |
| Hooks | Nested card per hook with matcher + command fields | `hooks.PreToolUse` |

### Source badges

Each field shows a colored pill indicating its source:

- **Global** (blue) — `~/.claude/settings.json`
- **Project** (green) — `.claude/settings.json`
- **Local** (orange) — `.claude/settings.local.json`
- **Managed** (gray, locked) — managed settings, read-only
- **Default** (dim) — Claude Code built-in default

Overridden values show a subtle strikethrough on the lower-priority value, visible on hover.

### Editing flow

1. Click a field to edit
2. Writes to the contextually appropriate file by default (project file when viewing project, global file when viewing global)
3. "Save to..." dropdown allows redirecting to a different level
4. Saves write immediately (optimistic update pattern, no Save button)

### Permissions special treatment

- Allow/deny/ask shown as three tagged lists
- Each entry parsed: `Bash(git:*)` renders as tool: `Bash`, pattern: `git:*`
- Add button opens mini-form: pick tool from known list, type specifier pattern
- Default mode shown as prominent select at top

## Data Layer

### New IPC handlers

| Channel | Input | Output | Purpose |
|---|---|---|---|
| `claude-config:get-version` | — | `{ version, path } \| null` | Run `claude --version`, cache result |
| `claude-config:get-global` | — | `{ settings, local, managed }` | Read all `~/.claude/settings*.json` |
| `claude-config:get-project` | `projectPath` | `{ settings } \| null` | Read `{path}/.claude/settings.json` |
| `claude-config:update-global` | `{ level, path[], value }` | Updated merged config | Write to global or local settings |
| `claude-config:update-project` | `{ projectPath, path[], value }` | Updated project config | Write to project settings |
| `claude-config:validate` | `{ settings, version }` | `ValidationResult[]` | Run health checks |
| `claude-config:has-settings` | `projectPaths[]` | `Record<string, boolean>` | Batch check for dashboard badges |

### New main process service: `ClaudeConfigManager`

Location: `src/main/services/infrastructure/ClaudeConfigManager.ts`

- Reads/writes Claude Code settings files (separate from app's own ConfigManager)
- JSON parsing, merging, atomic writes
- Version detection caching
- File watching for external changes

### New renderer state: `claudeConfigSlice`

New Zustand slice:

- State: `claudeVersion`, `globalSettings`, `projectSettings` (keyed by path), `validationResults`, loading/error
- Actions: `fetchClaudeVersion`, `fetchGlobalConfig`, `fetchProjectConfig`, `updateSetting`, `validateConfig`

### Dashboard integration

- On dashboard load, call `claude-config:has-settings` with all project paths
- RepositoryCard reads result to show/hide config badge

## Schema & Validation

### Bundled schema: `src/shared/claudeConfigSchema.ts`

```typescript
interface ClaudeSettingDefinition {
  key: string              // dot-path, e.g. "permissions.defaultMode"
  type: 'boolean' | 'string' | 'enum' | 'string[]' | 'object' | 'hooks'
  label: string
  description: string
  section: 'permissions' | 'model' | 'hooks' | 'plugins' | 'environment' | 'advanced'
  enumValues?: string[]
  defaultValue?: unknown
  since?: string           // Version introduced
  deprecatedIn?: string    // Version deprecated
  replacedBy?: string      // Dot-path of replacement
  validate?: (value: unknown) => string | null
}
```

### Validation results

```typescript
interface ValidationResult {
  level: 'error' | 'warning' | 'info'
  key: string
  message: string
  category: 'deprecated' | 'unknown' | 'invalid' | 'type-mismatch'
  fix?: { action: 'rename' | 'remove' | 'change-type', target?: string }
}
```

### Migration flow

- Deprecated settings: yellow banner + "Migrate" button
- Clicking Migrate writes replacement value and removes old key, same file
- Warns before overwriting if replacement key already has a value
- Unknown keys displayed in "Other" section without descriptions

## File Watching

- When Claude Config editor is open, watch relevant files (100ms debounce, reusing existing FileWatcher pattern)
- External change: re-read, diff, update store
- Conflicting in-flight edit: toast with "Reload" action
- Stop watching when editor closes
- Dashboard badges: no active watching, refreshed on dashboard load