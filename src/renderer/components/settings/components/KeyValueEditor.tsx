/**
 * KeyValueEditor - Editable key-value pairs.
 *
 * Used for object settings like env, enabledPlugins, etc.
 * Shows entries with key=value and X to remove, input fields to add new pairs.
 */

import { useCallback, useState } from 'react';

import { Plus, X } from 'lucide-react';

interface KeyValueEditorProps {
  readonly data: Record<string, unknown>;
  readonly onChange: (data: Record<string, unknown>) => void;
  readonly keyPlaceholder?: string;
  readonly valuePlaceholder?: string;
  readonly disabled?: boolean;
}

export const KeyValueEditor = ({
  data,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  disabled = false,
}: KeyValueEditorProps): React.JSX.Element => {
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');

  const entries = Object.entries(data);

  const handleAdd = useCallback(() => {
    const trimmedKey = newKey.trim();
    if (trimmedKey) {
      onChange({ ...data, [trimmedKey]: newValue || true });
      setNewKey('');
      setNewValue('');
    }
  }, [newKey, newValue, data, onChange]);

  const handleRemove = useCallback(
    (key: string) => {
      const updated = { ...data };
      delete updated[key];
      onChange(updated);
    },
    [data, onChange]
  );

  return (
    <div className="space-y-2">
      {entries.map(([key, value]) => (
        <div
          key={key}
          className="flex items-center gap-2 rounded px-2 py-1 text-xs"
          style={{
            backgroundColor: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
          }}
        >
          <span className="font-mono" style={{ color: 'var(--color-text-secondary)' }}>
            {key}
          </span>
          <span style={{ color: 'var(--color-text-muted)' }}>=</span>
          <span className="min-w-0 truncate font-mono" style={{ color: 'var(--color-text)' }}>
            {String(value)}
          </span>
          {!disabled && (
            <button
              onClick={() => handleRemove(key)}
              className="ml-auto shrink-0 transition-colors hover:text-red-400"
              style={{ color: 'var(--color-text-muted)' }}
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      ))}

      {!disabled && (
        <div className="flex gap-2">
          <input
            type="text"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            placeholder={keyPlaceholder}
            className="w-1/3 rounded px-2 py-1 text-xs outline-none"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text)',
              border: '1px solid var(--color-border)',
            }}
          />
          <input
            type="text"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder={valuePlaceholder}
            className="flex-1 rounded px-2 py-1 text-xs outline-none"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text)',
              border: '1px solid var(--color-border)',
            }}
          />
          <button
            onClick={handleAdd}
            className="rounded p-1 transition-colors hover:bg-white/5"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Plus className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
};
