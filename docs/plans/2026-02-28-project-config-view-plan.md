# Per-Project Settings View Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** When clicking a project's settings badge on the dashboard, show that project's `.claude/settings.json` in an editable form with inherited global values dimmed underneath.

**Architecture:** Add `selectedClaudeProjectPath` state to the store, wire the dashboard click to set it, then add a project rendering mode to `ClaudeConfigSection` that merges project data over inherited globals and uses project-scoped editing.

**Tech Stack:** React, Zustand, TypeScript, Tailwind CSS, Vitest

---

### Task 1: Add `selectedClaudeProjectPath` to Store

**Files:**
- Modify: `src/renderer/store/slices/claudeConfigSlice.ts:26-34` (interface) and `:71-79` (initial state)
- Test: `test/renderer/store/claudeConfigSlice.test.ts`

**Step 1: Write the failing test**

Add to the end of `test/renderer/store/claudeConfigSlice.test.ts`, before the final `});`:

```typescript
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
```

Also add `selectedClaudeProjectPath: null,` to the `beforeEach` `setState` call (after `projectHasSettings: {},`).

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run test/renderer/store/claudeConfigSlice.test.ts`
Expected: FAIL — `selectedClaudeProjectPath` and `selectClaudeProject` don't exist

**Step 3: Implement**

In `src/renderer/store/slices/claudeConfigSlice.ts`:

Add to interface (after line 34 `projectHasSettings`):
```typescript
  selectedClaudeProjectPath: string | null;
```

Add to actions (after line 36 before `fetchClaudeVersion`):
```typescript
  selectClaudeProject: (path: string | null) => void;
```

Add to initial state (after line 79 `projectHasSettings: {},`):
```typescript
  selectedClaudeProjectPath: null,
```

Add action implementation (after `projectHasSettings: {},` and `selectedClaudeProjectPath: null,`):
```typescript
  // Select a project for config viewing (null = global view)
  selectClaudeProject: (path: string | null) => {
    set({ selectedClaudeProjectPath: path });
  },
```

**Step 4: Run test to verify it passes**

Run: `pnpm vitest run test/renderer/store/claudeConfigSlice.test.ts`
Expected: All tests PASS

**Step 5: Commit**

```bash
git add src/renderer/store/slices/claudeConfigSlice.ts test/renderer/store/claudeConfigSlice.test.ts
git commit -m "feat: add selectedClaudeProjectPath to store"
```

---

### Task 2: Wire Dashboard Settings Click

**Files:**
- Modify: `src/renderer/components/dashboard/DashboardView.tsx:301-321` (useStore selector) and `:448-453` (onSettingsClick)

**Step 1: Add `selectClaudeProject` to the store selector**

In `src/renderer/components/dashboard/DashboardView.tsx`, find the `useStore(useShallow(...))` call inside `ProjectsGrid` (around line 310). Add `selectClaudeProject: s.selectClaudeProject,` after the `fetchClaudeProjectConfig` line.

The selector should now include:
```typescript
      fetchClaudeProjectConfig: s.fetchClaudeProjectConfig,
      selectClaudeProject: s.selectClaudeProject,
```

**Step 2: Call `selectClaudeProject` in `onSettingsClick`**

Find the `onSettingsClick` callback (around line 448). Add `selectClaudeProject(repoPath);` as the first call:

```typescript
            onSettingsClick={() => {
              if (repoPath) {
                selectClaudeProject(repoPath);
                openSettingsTab('claude-config');
                void fetchClaudeProjectConfig(repoPath);
              }
            }}
```

**Step 3: Run tests to verify nothing broke**

Run: `pnpm vitest run`
Expected: All existing tests PASS

**Step 4: Commit**

```bash
git add src/renderer/components/dashboard/DashboardView.tsx
git commit -m "feat: wire dashboard settings click to selectClaudeProject"
```

---

### Task 3: Add Project Config View to ClaudeConfigSection

**Files:**
- Modify: `src/renderer/components/settings/sections/ClaudeConfigSection.tsx`

This is the main UI work. The component needs to:
1. Read project selection state from the store
2. When a project is selected, show a project header with back button and git notice
3. Merge project data over inherited globals for display
4. Build a resolved list with project-level keys getting `level: 'project'`
5. Use `updateClaudeProjectSetting` for edits
6. Show inherited settings dimmed and read-only

**Step 1: Add store selectors for project mode**

After the existing store selectors (line 110), add:

```typescript
  const selectedProjectPath = useStore((s) => s.selectedClaudeProjectPath);
  const projectConfigs = useStore((s) => s.claudeProjectConfigs);
  const selectClaudeProject = useStore((s) => s.selectClaudeProject);
  const updateProjectSetting = useStore((s) => s.updateClaudeProjectSetting);
```

**Step 2: Add project-specific derived state**

After the existing `merged` and `resolved` memos (around line 149), add:

```typescript
  // Project mode derived state
  const projectConfig = selectedProjectPath ? projectConfigs[selectedProjectPath] ?? null : null;
  const isProjectMode = !!selectedProjectPath && !!projectConfig;

  const projectMerged = useMemo(() => {
    if (!projectConfig) return merged;
    // Project data overrides inherited global merged data
    return { ...projectConfig.inherited.merged, ...projectConfig.project.data };
  }, [projectConfig, merged]);

  const projectResolved = useMemo((): { key: string; level: ClaudeConfigLevel }[] => {
    if (!projectConfig) return resolved;
    // Build resolved: project keys get 'project', inherited keys keep their level
    const projectKeys = new Set<string>();
    const collectKeys = (obj: Record<string, unknown>, prefix: string): void => {
      for (const [k, v] of Object.entries(obj)) {
        const fullKey = prefix ? `${prefix}.${k}` : k;
        projectKeys.add(fullKey);
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          collectKeys(v as Record<string, unknown>, fullKey);
        }
      }
    };
    collectKeys(projectConfig.project.data, '');

    // Start with inherited resolved settings
    const result: { key: string; level: ClaudeConfigLevel }[] = [
      ...projectConfig.inherited.resolved.map((r) => ({ key: r.key, level: r.level })),
    ];

    // Override or add project-level keys
    for (const key of projectKeys) {
      const existingIdx = result.findIndex((r) => r.key === key);
      if (existingIdx >= 0) {
        result[existingIdx] = { key, level: 'project' };
      } else {
        result.push({ key, level: 'project' });
      }
    }

    return result;
  }, [projectConfig, resolved]);

  // Project name from path (last segment)
  const projectName = selectedProjectPath
    ? selectedProjectPath.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? selectedProjectPath
    : '';
```

**Step 3: Add project-specific handlers**

After the existing `handleMoveTo` callback, add:

```typescript
  // Handle setting changes in project mode
  const handleProjectSettingChange = useCallback(
    (key: string, value: unknown) => {
      if (!selectedProjectPath) return;
      const keyPath = key.split('.');
      void updateProjectSetting(selectedProjectPath, keyPath, value);
    },
    [selectedProjectPath, updateProjectSetting]
  );
```

**Step 4: Add project view rendering**

Insert a new block between the `showLayerPanel` check (line 211) and the `loading` check (line 228). This renders when in project mode:

```typescript
  // ── Render project config view ────────────────────────────────────────

  if (isProjectMode) {
    const effectiveMerged = projectMerged;
    const effectiveResolved = projectResolved;

    return (
      <div>
        {/* Project header */}
        <div className="mb-4">
          <button
            onClick={() => selectClaudeProject(null)}
            className="mb-3 flex items-center gap-1.5 text-xs transition-colors hover:opacity-80"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <ChevronRight className="size-3 rotate-180" />
            Back to Global Settings
          </button>
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
              {projectName}
            </h2>
            <SourceBadge level="project" />
          </div>
          <p
            className="mt-1.5 text-xs"
            style={{ color: 'var(--color-text-muted)' }}
          >
            Project settings are in{' '}
            <code
              className="rounded px-1 py-0.5 font-mono text-[10px]"
              style={{ backgroundColor: 'var(--color-surface-raised)' }}
            >
              .claude/settings.json
            </code>
            {' '}&mdash; changes will appear in git.
          </p>
        </div>

        {/* Collapsible sections — same as global but with project data */}
        {SECTIONS.map((section) => {
          const settings = getSettingsBySection(section.id as ClaudeSettingDefinition['section']);
          if (settings.length === 0) return null;

          return (
            <CollapsibleSection
              key={section.id}
              title={section.title}
              expanded={!!expandedSections[section.id]}
              onToggle={() => toggleSection(section.id)}
            >
              {settings.map((def) => {
                const sourceLevel = getSourceLevel(def.key, effectiveResolved);
                const isProjectLevel = sourceLevel === 'project';
                const isInherited = !isProjectLevel && sourceLevel !== 'default';

                return (
                  <div
                    key={def.key}
                    style={{ opacity: isInherited ? 0.5 : 1 }}
                  >
                    <SettingField
                      definition={def}
                      value={getNestedValue(effectiveMerged, def.key)}
                      sourceLevel={sourceLevel}
                      disabled={isInherited}
                      onChange={(value) => handleProjectSettingChange(def.key, value)}
                      onCopyTo={handleCopyTo}
                      onRemove={handleRemove}
                      onManageLayers={() => setShowLayerPanel(true)}
                    />
                  </div>
                );
              })}
            </CollapsibleSection>
          );
        })}
      </div>
    );
  }
```

**Step 5: Add `SourceBadge` import**

Add `SourceBadge` to the imports from the components. Find the existing import block and add:

```typescript
import { SourceBadge } from '../components/SourceBadge';
```

**Step 6: Run tests and lint**

Run: `pnpm vitest run && pnpm lint:fix`
Expected: All tests PASS, no lint errors

**Step 7: Commit**

```bash
git add src/renderer/components/settings/sections/ClaudeConfigSection.tsx
git commit -m "feat: add project config view to ClaudeConfigSection"
```

---

### Task 4: Clear Project Selection on Tab Navigation

**Files:**
- Modify: `src/renderer/components/settings/sections/ClaudeConfigSection.tsx`

When the user navigates to the Claude Config tab directly (not via dashboard), they should see the global view. Also, when they navigate away and back, the project selection should be cleared.

**Step 1: Add cleanup on unmount**

Add a `useEffect` cleanup that clears the project selection when the component unmounts:

```typescript
  // Clear project selection when leaving the Claude Config section
  useEffect(() => {
    return () => {
      selectClaudeProject(null);
    };
  }, [selectClaudeProject]);
```

Place this after the existing `useEffect` hooks (after the validation effect around line 145).

**Step 2: Run tests**

Run: `pnpm vitest run`
Expected: All tests PASS

**Step 3: Commit**

```bash
git add src/renderer/components/settings/sections/ClaudeConfigSection.tsx
git commit -m "feat: clear project selection on unmount"
```

---

### Task 5: Final Lint and Quality Check

**Files:**
- All modified files

**Step 1: Run full test suite**

Run: `pnpm vitest run`
Expected: All tests PASS

**Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: No errors

**Step 3: Run lint**

Run: `pnpm lint:fix`
Expected: No errors (or auto-fixed)

**Step 4: Fix any issues found, then commit**

```bash
git add -A
git commit -m "fix: lint and quality cleanup for project config view"
```

Only create this commit if there are actual fixes needed. Skip if everything is clean.
