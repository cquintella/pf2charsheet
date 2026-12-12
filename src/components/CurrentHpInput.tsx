import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext';

interface CurrentHpInputProps {
  value: number;
  max?: number;
  lockExempt: boolean;
  className: string;
  onChange: (value: number) => void;
}

export function CurrentHpInput({ value, max, lockExempt, className, onChange }: CurrentHpInputProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  const limit = max ?? Infinity;

  return (
    <input
      type="number"
      data-lock-exempt={lockExempt || undefined}
      aria-label={t('session.currentHp')}
      min={0}
      max={max}
      step={1}
      value={draft ?? value}
      onFocus={event => event.currentTarget.select()}
      onChange={event => {
        const { value: text, valueAsNumber } = event.currentTarget;
        setDraft(text);
        if (Number.isInteger(valueAsNumber) && valueAsNumber >= 0 && valueAsNumber <= limit) onChange(valueAsNumber);
      }}
      onBlur={event => {
        const { valueAsNumber } = event.currentTarget;
        setDraft(null);
        if (Number.isFinite(valueAsNumber)) {
          const next = Math.max(0, Math.min(limit, Math.floor(valueAsNumber)));
          if (next !== value) onChange(next);
        }
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
      className={className}
    />
  );
}
