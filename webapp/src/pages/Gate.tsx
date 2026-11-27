// Шлюз: провинция проживания и дата рождения → сервер решает, можно ли открыть витрину
import { useMemo, useState } from 'react';
import { api, ApiError } from '../api/client';
import type { GateResult } from '../api/types';
import { HealthWarning } from '../components/common';
import { MainButton } from '../components/MainButton';
import { useI18n } from '../i18n';
import { useSession } from '../state/session';
import { haptic } from '../telegram/webapp';

type Outcome = null | { kind: 'under-age'; age: number } | { kind: 'closed'; province: string; reason: string } | { kind: 'denied' };

export function Gate() {
  const { shop, me, refreshMe } = useSession();
  const { t } = useI18n();
  const regulated = shop.regulated!;
  const provinces = regulated.provinces;
  const [province, setProvince] = useState(me.gate.province ?? regulated.sellerProvince);
  const [birthDate, setBirthDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState<Outcome>(me.gate.deniedUntil ? { kind: 'denied' } : null);

  const selected = provinces.find((item) => item.code === province);
  const served = provinces.filter((item) => item.allowed).map((item) => item.name).join(', ');
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  async function submit() {
    setError('');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      setError(t('gate.badDate'));
      haptic.error();
      return;
    }
    setBusy(true);
    try {
      const result = await api.post<GateResult>('/gate', { province, birthDate });
      if (result.allowed) {
        haptic.success();
        await refreshMe();
        return;
      }
      haptic.error();
      if (result.reason === 'under-age') setOutcome({ kind: 'under-age', age: result.minAge ?? selected?.minAge ?? 19 });
      else if (result.reason === 'denied-recently') setOutcome({ kind: 'denied' });
      else setOutcome({ kind: 'closed', province: selected?.name ?? province, reason: result.reason ?? 'not-verified' });
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === 'bad-birth-date' ? t('gate.badDate') : t('common.errorServer'));
    } finally {
      setBusy(false);
    }
  }

  if (outcome?.kind === 'under-age' || outcome?.kind === 'denied') {
    return (
      <main className="page gate">
        <HealthWarning text={regulated.warning} attribution={regulated.warningAttribution} />
        <div className="gate-result">
          <h1>{t('gate.underAgeTitle')}</h1>
          <p>{outcome.kind === 'under-age' ? t('gate.underAgeText', { age: outcome.age }) : t('gate.deniedRecently')}</p>
        </div>
      </main>
    );
  }

  if (outcome?.kind === 'closed') {
    return (
      <main className="page gate">
        <HealthWarning text={regulated.warning} attribution={regulated.warningAttribution} />
        <div className="gate-result">
          <h1>{t('gate.closedTitle', { province: outcome.province })}</h1>
          <p>{outcome.reason === 'prohibited' ? t('gate.closedProhibited') : t('gate.closedNotVerified', { served })}</p>
          <button type="button" className="secondary-button" onClick={() => setOutcome(null)}>{t('gate.changeProvince')}</button>
        </div>
      </main>
    );
  }

  return (
    <main className="page gate">
      <HealthWarning text={regulated.warning} attribution={regulated.warningAttribution} />
      <div className="gate-head">
        <p className="eyebrow">{shop.name}</p>
        <h1>{t('gate.title')}</h1>
        <p className="lead">{t('gate.lead')}</p>
      </div>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate>
        <label className="field">
          <span className="field-label">{t('gate.province')}</span>
          <select value={province} onChange={(event) => { setProvince(event.target.value); haptic.select(); }}>
            {provinces.map((item) => (
              <option key={item.code} value={item.code}>
                {item.allowed ? item.name : `${item.name} — ${t('gate.notServed')}`}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">{t('gate.birthDate')}</span>
          <input type="date" value={birthDate} max={today} min="1900-01-01" onChange={(event) => setBirthDate(event.target.value)} required aria-invalid={Boolean(error)} aria-describedby="gate-hint" />
        </label>
        {error ? <p className="field-error" role="alert">{error}</p> : null}
        <p className="hint" id="gate-hint">{t('common.adultsOnly', { age: selected?.minAge ?? 19 })}. {t('gate.idNotice')}</p>
        <p className="hint">{t('gate.privacy')}</p>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
      <MainButton text={t('gate.continue')} onClick={() => void submit()} progress={busy} />
    </main>
  );
}
