// Общие элементы экранов: предупреждение Health Canada, шапка с «Назад» вне Telegram, состояния загрузки и ошибок
import type { ReactNode } from 'react';
import { ApiError } from '../api/client';
import { useI18n } from '../i18n';
import { useNav } from '../nav';
import { insideTelegram } from '../telegram/webapp';

// Предупреждение о вреде: чёрный текст на белом с рамкой, как на упаковке, вверху экранов витрины.
// Занимает не меньше 20 % высоты экрана (см. docs/legal/canada-vaping.md — требования VPPR к рекламе)
export function HealthWarning({ text, attribution, compact = false }: { text: string; attribution?: string; compact?: boolean }) {
  const [label, ...rest] = text.split(':');
  return (
    <aside className={`health-warning${compact ? ' compact' : ''}`} role="note" aria-label="Health warning">
      <p>
        <strong>{label}:</strong>
        {rest.join(':')}
      </p>
      {attribution ? <span className="health-warning-source">{attribution}</span> : null}
    </aside>
  );
}

export function TopBar({ title, right }: { title?: string; right?: ReactNode }) {
  const { depth, back } = useNav();
  const { t } = useI18n();
  const showBack = depth > 1 && !insideTelegram();
  if (!title && !showBack && !right) return null;
  return (
    <header className="top-bar">
      {showBack ? (
        <button type="button" className="icon-button" onClick={back} aria-label={t('common.back')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
      ) : <span className="top-bar-spacer" />}
      {title ? <h1 className="top-bar-title">{title}</h1> : <span />}
      <div className="top-bar-right">{right}</div>
    </header>
  );
}

export function Loading({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="state-block" role="status" aria-live="polite">
      <span className="spinner large" aria-hidden="true" />
      <p>{label ?? t('common.loading')}</p>
    </div>
  );
}

export function ErrorBlock({ error, onRetry }: { error: ApiError | Error | null; onRetry?: () => void }) {
  const { t } = useI18n();
  const network = error instanceof ApiError && error.status === 0;
  // 401 — подпись Telegram устарела (приложение долго было открыто): помогает только открыть заново
  const expired = error instanceof ApiError && error.status === 401;
  return (
    <div className="state-block" role="alert">
      <h2>{t('common.errorTitle')}</h2>
      <p>{expired ? t('common.sessionExpired') : network ? t('common.errorNetwork') : t('common.errorServer')}</p>
      {onRetry ? <button type="button" className="secondary-button" onClick={onRetry}>{t('common.retry')}</button> : null}
    </div>
  );
}

export function Section({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`section ${className}`}>
      {title ? <h2 className="section-title">{title}</h2> : null}
      <div className="section-body">{children}</div>
    </section>
  );
}

export function Icon({ name }: { name: 'cart' | 'orders' | 'profile' | 'search' | 'close' | 'check' | 'id' | 'admin' }) {
  const paths: Record<string, ReactNode> = {
    cart: <><path d="M3 4h2l2.4 10.2a1.5 1.5 0 0 0 1.5 1.1h8.6a1.5 1.5 0 0 0 1.5-1.1L21 7H6.2" /><circle cx="9.5" cy="19.5" r="1.3" /><circle cx="17.5" cy="19.5" r="1.3" /></>,
    orders: <><rect x="5" y="3.5" width="14" height="17" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>,
    profile: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c1.3-3.4 4-5 7-5s5.7 1.6 7 5" /></>,
    search: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
    close: <path d="M6 6l12 12M18 6L6 18" />,
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    id: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="11" r="2.2" /><path d="M5.8 16c.7-1.5 1.8-2.2 3.2-2.2s2.5.7 3.2 2.2M14.5 10h4M14.5 13.5h3" /></>,
    admin: <><path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z" /><path d="M9 12l2 2 4-4" /></>,
  };
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>;
}
