// Заказ принят: номер, что дальше; статусы приходят в чат бота
import { useEffect } from 'react';
import { Icon } from '../components/common';
import { MainButton } from '../components/MainButton';
import { useI18n } from '../i18n';
import { useNav } from '../nav';
import { haptic } from '../telegram/webapp';

export function OrderPlaced({ number, awaitingAge }: { number: number; awaitingAge: boolean }) {
  const { t } = useI18n();
  const { reset, push } = useNav();
  useEffect(() => haptic.success(), []);
  return (
    <main className="page placed">
      <div className="placed-mark" aria-hidden="true"><Icon name="check" /></div>
      <h1>{t('placed.title', { number })}</h1>
      <p className="lead">{awaitingAge ? t('placed.awaitingAge') : t('placed.text')}</p>
      <button type="button" className="secondary-button" onClick={() => { reset({ name: 'home' }); push({ name: 'orders' }); }}>{t('placed.toOrders')}</button>
      <MainButton text={t('placed.toShop')} onClick={() => reset({ name: 'home' })} />
    </main>
  );
}
