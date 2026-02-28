/**
 * ClaudeConfigSection - Settings section for managing Claude Code's own configuration.
 * Displays version info and settings loaded from ~/.claude/settings.json and related files.
 */

import { useEffect } from 'react';

import { useStore } from '@renderer/store';
import { Loader2 } from 'lucide-react';

export const ClaudeConfigSection = (): React.JSX.Element => {
  const claudeVersion = useStore((s) => s.claudeVersion);
  const globalConfig = useStore((s) => s.claudeGlobalConfig);
  const loading = useStore((s) => s.claudeConfigLoading);
  const error = useStore((s) => s.claudeConfigError);
  const fetchVersion = useStore((s) => s.fetchClaudeVersion);
  const fetchGlobal = useStore((s) => s.fetchClaudeGlobalConfig);

  useEffect(() => {
    void fetchVersion();
    void fetchGlobal();
  }, [fetchVersion, fetchGlobal]);

  if (loading) {
    return (
      <div className="flex items-center gap-3 py-8" style={{ color: 'var(--color-text-muted)' }}>
        <Loader2 className="size-4 animate-spin" />
        <span className="text-sm">Loading Claude Code settings...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2">
        <p className="text-sm text-red-400">{error}</p>
      </div>
    );
  }

  return (
    <div>
      {/* Version header */}
      <div className="mb-6 flex items-center gap-3">
        {claudeVersion ? (
          <span
            className="rounded-md px-3 py-1 text-sm font-medium"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text)',
              border: '1px solid var(--color-border-emphasis)',
            }}
          >
            Claude Code v{claudeVersion.version}
          </span>
        ) : (
          <span
            className="rounded-md px-3 py-1 text-sm"
            style={{
              backgroundColor: 'rgba(234, 179, 8, 0.1)',
              color: '#eab308',
              border: '1px solid rgba(234, 179, 8, 0.2)',
            }}
          >
            Claude Code not found on PATH
          </span>
        )}
      </div>

      {/* Summary — full form editor built in Task 7 */}
      {globalConfig && (
        <div className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          <p>
            Settings loaded from{' '}
            {
              [globalConfig.user, globalConfig.local, globalConfig.managed].filter((f) => f.exists)
                .length
            }{' '}
            file(s). {globalConfig.resolved.length} resolved settings.
          </p>
        </div>
      )}
    </div>
  );
};
