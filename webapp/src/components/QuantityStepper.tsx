// Количество «− 1 +» (1–99)
import { useI18n } from '../i18n';
import { haptic } from '../telegram/webapp';

export function QuantityStepper({ value, onChange, min = 1, max = 99, small = false }: { value: number; onChange(next: number): void; min?: number; max?: number; small?: boolean }) {
  const { t } = useI18n();
  const change = (next: number) => {
    if (next < min || next > max) return;
    haptic.select();
    onChange(next);
  };
  return (
    <div className={`stepper${small ? ' small' : ''}`}>
      <button type="button" onClick={() => change(value - 1)} disabled={value <= min} aria-label={t('cart.decrease')}>−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => change(value + 1)} disabled={value >= max} aria-label={t('cart.increase')}>+</button>
    </div>
  );
}
