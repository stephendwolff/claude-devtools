/**
 * StringListEditor - Editable list of strings with add/remove.
 *
 * Used for string[] settings like permissions.allow, permissions.deny, etc.
 * Shows items as chips with X buttons, input field + Plus button to add.
 */

import { useCallback, useState } from 'react';

import { Plus, X } from 'lucide-react';

interface StringListEditorProps {
  readonly items: string[];
  readonly onChange: (items: string[]) => void;
  readonly placeholder?: string;
  readonly disabled?: boolean;
}

export const StringListEditor = ({
  items,
  onChange,
  placeholder = 'Add item...',
  disabled = false,
}: StringListEditorProps): React.JSX.Element => {
  const [input, setInput] = useState('');

  const handleAdd = useCallback(() => {
    const trimmed = input.trim();
    if (trimmed && !items.includes(trimmed)) {
      onChange([...items, trimmed]);
      setInput('');
    }
  }, [input, items, onChange]);

  const handleRemove = useCallback(
    (index: number) => {
      onChange(items.filter((_, i) => i !== index));
    },
    [items, onChange]
  );

  return (
    <div className="space-y-2">
      {/* Existing items */}
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {items.map((item, index) => (
            <span
              key={`${item}-${index}`}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs"
              style={{
                backgroundColor: 'var(--color-surface-raised)',
                color: 'var(--color-text-secondary)',
                border: '1px solid var(--color-border)',
              }}
            >
              <span className="font-mono">{item}</span>
              {!disabled && (
                <button
                  onClick={() => handleRemove(index)}
                  className="transition-colors hover:text-red-400"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  <X className="size-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {/* Add input */}
      {!disabled && (
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder={placeholder}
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
