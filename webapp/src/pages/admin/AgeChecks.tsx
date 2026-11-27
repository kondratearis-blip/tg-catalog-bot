// Очередь проверки документов: фото загружается только при открытии заявки и нигде не кэшируется
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ErrorBlock, Loading, TopBar } from '../../components/common';
import { dateTime } from '../../format';
import { initData, haptic } from '../../telegram/webapp';
import { useAdminText } from './text';
import type { AgeCheck } from './types';
import { useAdminData } from './useAdminData';

function CheckCard({ check, onDone }: { check: AgeCheck; onDone(): void }) {
  const { a, locale } = useAdminText();
  const [image, setImage] = useState('');
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Картинка идёт с заголовком авторизации — поэтому через fetch и blob, а не <img src>
  useEffect(() => {
    let url = '';
    let cancelled = false;
    fetch(`/api/app/admin/age-checks/${check.id}/image`, { headers: { authorization: `tma ${initData()}` }, cache: 'no-store' })
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setImage(url);
      })
      .catch(() => setError('image'));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [check.id]);

  async function decide(status: 'verified' | 'rejected') {
    setBusy(true);
    setError('');
    try {
      await api.post(`/admin/age-checks/${check.id}/decide`, { status, reason });
      haptic.success();
      onDone();
    } catch (caught) {
      haptic.error();
      setError(caught instanceof ApiError ? caught.code : 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="check-card">
      <p className="row-text"><strong>{check.firstName || '—'}</strong>{check.username ? ` · @${check.username}` : ''}{check.province ? ` · ${check.province}` : ''}</p>
      <p className="hint">{a('submitted', { date: dateTime(check.createdAt, locale) })}</p>
      <div className="id-preview filled">{image ? <img src={image} alt="ID" /> : <span className="spinner large" />}</div>
      <p className="hint">{a('checkHint', { age: 19 })}</p>
      {rejecting ? (
        <label className="field">
          <span className="field-label">{a('rejectReason')}</span>
          <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder={a('rejectPlaceholder')} maxLength={200} />
        </label>
      ) : null}
      {error ? <p className="field-error">{error}</p> : null}
      <div className="button-row">
        {rejecting ? (
          <>
            <button type="button" className="secondary-button" onClick={() => setRejecting(false)} disabled={busy}>{a('cancel')}</button>
            <button type="button" className="secondary-button danger" onClick={() => void decide('rejected')} disabled={busy || reason.trim().length < 3}>{a('reject')}</button>
          </>
        ) : (
          <>
            <button type="button" className="secondary-button danger" onClick={() => setRejecting(true)} disabled={busy}>{a('reject')}</button>
            <button type="button" className="secondary-button primary" onClick={() => void decide('verified')} disabled={busy || !image}>{a('approve')}</button>
          </>
        )}
      </div>
    </li>
  );
}

export function AgeChecks() {
  const { a } = useAdminText();
  const { data, error, reload } = useAdminData<{ ok: true; checks: AgeCheck[]; storageReady: boolean }>('/admin/age-checks');
  if (error) return <ErrorBlock error={error} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  return (
    <main className="page admin">
      <TopBar title={a('checks')} />
      {!data.storageReady ? <div className="callout warning"><p>{a('storageMissing')}</p></div> : null}
      {!data.checks.length ? <p className="empty">{a('noChecks')}</p> : null}
      <ul className="check-list">
        {data.checks.map((check) => <CheckCard key={check.id} check={check} onDone={() => void reload()} />)}
      </ul>
    </main>
  );
}
