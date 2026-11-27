// Настройки режима регулируемых товаров: продавец, провинции доставки, флаги функций.
// Сервер не даст включить оформление и доставку без полного чек-листа и не даст включить онлайн-оплату.
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ErrorBlock, Loading, TopBar } from '../../components/common';
import { MainButton } from '../../components/MainButton';
import { useNav } from '../../nav';
import { useSession } from '../../state/session';
import { haptic } from '../../telegram/webapp';
import { useAdminText } from './text';
import type { ComplianceData, Regulated } from './types';
import { useAdminData } from './useAdminData';

export function Compliance() {
  const { a, locale } = useAdminText();
  const { push } = useNav();
  const { refreshMe } = useSession();
  const { data, error, reload } = useAdminData<ComplianceData>('/admin/compliance');
  const [draft, setDraft] = useState<Regulated | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (data?.regulated) setDraft(structuredClone(data.regulated));
  }, [data]);

  if (error) return <ErrorBlock error={error} onRetry={() => void reload()} />;
  if (!data || !draft) return <Loading />;
  const set = (patch: Partial<Regulated>) => { setDraft({ ...draft, ...patch }); setSaved(false); };

  async function submit() {
    setBusy(true);
    setMessages([]);
    try {
      const { flags, ...rest } = draft!;
      await api.post('/admin/compliance', { regulated: { ...rest, flags: { checkout: flags.checkout, delivery: flags.delivery } } });
      haptic.success();
      setSaved(true);
      await reload();
      await refreshMe();
    } catch (caught) {
      haptic.error();
      if (caught instanceof ApiError && caught.code === 'checklist-incomplete') setMessages([a('needChecklist')]);
      else if (caught instanceof ApiError && Array.isArray(caught.details)) setMessages(caught.details as string[]);
      else setMessages([caught instanceof Error ? caught.message : 'error']);
    } finally {
      setBusy(false);
    }
  }

  const toggleProvince = (code: string) => set({ shipProvinces: draft.shipProvinces.includes(code) ? draft.shipProvinces.filter((item) => item !== code) : [...draft.shipProvinces, code] });

  return (
    <main className="page admin">
      <TopBar title={a('compliance')} />
      <div className="form">
        <label className="field"><span className="field-label">{a('legalName')}</span><input value={draft.sellerLegalName} maxLength={120} onChange={(event) => set({ sellerLegalName: event.target.value })} /></label>
        <label className="field"><span className="field-label">{a('businessNumber')}</span><input value={draft.businessNumber} maxLength={20} onChange={(event) => set({ businessNumber: event.target.value })} /></label>
        <label className="field"><span className="field-label">{a('sellerAddress')}</span><input value={draft.sellerAddress} maxLength={200} onChange={(event) => set({ sellerAddress: event.target.value })} /></label>
        <label className="field"><span className="field-label">{a('supportEmail')}</span><input type="email" value={draft.supportEmail} maxLength={120} onChange={(event) => set({ supportEmail: event.target.value })} /></label>
        <label className="check-row"><input type="checkbox" checked={draft.specialtyVapeStore} onChange={(event) => set({ specialtyVapeStore: event.target.checked })} /><span>{a('specialty')}</span></label>
        <label className="check-row"><input type="checkbox" checked={draft.phuConfirmedOnlineFlavours} onChange={(event) => set({ phuConfirmedOnlineFlavours: event.target.checked })} /><span>{a('phuConfirmed')}</span></label>

        <fieldset className="choice-group">
          <legend className="section-title">{a('shipTo')}</legend>
          {data.provinces.map((province) => (
            <label key={province.code} className={`check-row${province.onlineSales !== 'allowed' ? ' muted' : ''}`}>
              <input type="checkbox" checked={draft.shipProvinces.includes(province.code)} disabled={province.onlineSales !== 'allowed'} onChange={() => toggleProvince(province.code)} />
              <span>{locale === 'ru' ? province.nameRu : province.name} · {province.minAge}+{province.onlineSales !== 'allowed' ? ` — ${a('closedProvince')}` : ''}</span>
            </label>
          ))}
        </fieldset>

        <fieldset className="choice-group">
          <legend className="section-title">{a('flags')}</legend>
          <label className="check-row"><input type="checkbox" checked={draft.flags.checkout} onChange={(event) => set({ flags: { ...draft.flags, checkout: event.target.checked } })} /><span>{a('flagCheckout')}</span></label>
          <label className="check-row"><input type="checkbox" checked={draft.flags.delivery} onChange={(event) => set({ flags: { ...draft.flags, delivery: event.target.checked } })} /><span>{a('flagDelivery')}</span></label>
          <label className="check-row muted"><input type="checkbox" checked={false} disabled /><span>{a('flagOnline')}</span></label>
          {!data.checklist.complete ? <p className="hint">{a('needChecklist')} <button type="button" className="link-button" onClick={() => push({ name: 'admin-checklist' })}>{a('checklist')}</button></p> : null}
        </fieldset>
      </div>
      {messages.length ? <div className="callout warning"><ul>{messages.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
      {saved ? <p className="hint" role="status">{a('saved')}</p> : null}
      <MainButton text={a('save')} onClick={() => void submit()} progress={busy} />
    </main>
  );
}
