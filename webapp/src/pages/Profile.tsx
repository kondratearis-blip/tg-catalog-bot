// Профиль: сохранённые контакты, провинция, статус проверки документа, политика, удаление данных, вход в админку
import { useState } from 'react';
import { api, ApiError } from '../api/client';
import { Icon, Section, TopBar } from '../components/common';
import { useI18n } from '../i18n';
import { useNav } from '../nav';
import { useCart } from '../state/cart';
import { resetCheckoutDraft } from './Checkout';
import { useSession } from '../state/session';
import { confirmDialog, haptic } from '../telegram/webapp';

export function Profile() {
  const { me, shop, refreshMe } = useSession();
  const { reload } = useCart();
  const { t } = useI18n();
  const { push, reset } = useNav();
  const [message, setMessage] = useState('');
  const contacts = [me.contacts.name, me.contacts.phone, [me.contacts.address, me.contacts.city, me.contacts.postalCode].filter(Boolean).join(', ')].filter(Boolean);
  const provinceName = shop.regulated?.provinces.find((item) => item.code === me.gate.province)?.name ?? me.gate.province;

  async function deleteData() {
    if (!(await confirmDialog(t('profile.deleteConfirm')))) return;
    try {
      await api.post('/me/delete');
    } catch (caught) {
      haptic.error();
      setMessage(caught instanceof ApiError && caught.code === 'active-orders' ? t('profile.deleteBlocked') : t('common.errorServer'));
      return;
    }
    haptic.success();
    resetCheckoutDraft();
    setMessage(t('profile.deleted'));
    await reload();
    await refreshMe();
    reset({ name: 'home' });
  }

  return (
    <main className="page profile">
      <TopBar title={t('profile.title')} />
      <Section title={t('profile.contacts')}>
        {contacts.length ? contacts.map((line) => <p key={line} className="row-text">{line}</p>) : <p className="row-text hint">{t('profile.noContacts')}</p>}
      </Section>
      {shop.regulated ? (
        <>
          <Section title={t('profile.province')}>
            <p className="row-text">{provinceName}</p>
          </Section>
          <Section title={t('profile.age')}>
            <button type="button" className="row-button" onClick={() => push({ name: 'verify' })}>
              <Icon name="id" />
              <span>{t(`profile.age.${me.ageStatus}`)}</span>
            </button>
          </Section>
        </>
      ) : null}
      <Section>
        <button type="button" className="row-button" onClick={() => push({ name: 'orders' })}><Icon name="orders" /><span>{t('home.orders')}</span></button>
        <button type="button" className="row-button" onClick={() => push({ name: 'privacy' })}><Icon name="profile" /><span>{t('profile.privacy')}</span></button>
        {me.isOwner ? <button type="button" className="row-button" onClick={() => push({ name: 'admin' })}><Icon name="admin" /><span>{t('profile.admin')}</span></button> : null}
      </Section>
      <button type="button" className="secondary-button danger wide" onClick={() => void deleteData()}>{t('profile.delete')}</button>
      {message ? <p className="hint" role="status">{message}</p> : null}
    </main>
  );
}
