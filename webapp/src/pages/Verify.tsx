// Проверка документа: фото удостоверения → сжатие на телефоне до 2000 px → зашифрованная заявка владельцу
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
import { Icon, TopBar } from '../components/common';
import { MainButton } from '../components/MainButton';
import { useI18n } from '../i18n';
import { useNav } from '../nav';
import { useSession } from '../state/session';
import { haptic } from '../telegram/webapp';

const maxBytes = 5 * 1024 * 1024;
const maxSide = 2000;

// Большие фото с камеры уменьшаем: быстрее загрузка, меньше лишних данных
async function prepare(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('type');
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= maxBytes) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (blob && blob.size <= maxBytes) return blob;
  } catch {
    // createImageBitmap недоступен — отправляем как есть, если влезает
  }
  if (file.size > maxBytes) throw new Error('size');
  return file;
}

export function Verify({ returnTo }: { returnTo?: 'checkout' }) {
  const { me, refreshMe } = useSession();
  const { t } = useI18n();
  const { back } = useNav();
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      const prepared = await prepare(file);
      setBlob(prepared);
      setPreview(URL.createObjectURL(prepared));
      haptic.select();
    } catch (caught) {
      setError(caught instanceof Error && caught.message === 'type' ? t('verify.badType') : t('verify.tooBig'));
    }
  }

  async function upload() {
    if (!blob) return;
    setBusy(true);
    setError('');
    try {
      const typed = blob.type ? blob : new Blob([blob], { type: 'image/jpeg' });
      await api.post('/verify', typed);
      haptic.success();
      await refreshMe();
      setBlob(null);
      if (returnTo === 'checkout') back();
    } catch (caught) {
      haptic.error();
      if (caught instanceof ApiError && caught.code === 'upload-limit') setError(t('verify.limit'));
      else if (caught instanceof ApiError && caught.code === 'bad-image') setError(t('verify.badType'));
      else setError(t('common.errorServer'));
    } finally {
      setBusy(false);
    }
  }

  if (me.ageStatus === 'verified' || (me.ageStatus === 'pending' && !blob)) {
    const verified = me.ageStatus === 'verified';
    return (
      <main className="page verify">
        <TopBar title={t('verify.title')} />
        <div className="state-block">
          <div className="placed-mark" aria-hidden="true"><Icon name={verified ? 'check' : 'id'} /></div>
          <h2>{verified ? t('verify.verifiedTitle') : t('verify.pendingTitle')}</h2>
          <p>{verified ? t('verify.verifiedText') : t('verify.pendingText')}</p>
        </div>
        {returnTo === 'checkout' ? <MainButton text={t('common.back')} onClick={back} /> : null}
      </main>
    );
  }

  return (
    <main className="page verify">
      <TopBar title={t('verify.title')} />
      {me.ageStatus === 'rejected' ? (
        <div className="callout warning">
          <strong>{t('verify.rejectedTitle')}</strong>
          <p>{t('verify.rejectedText', { reason: me.ageReason || '—' })}</p>
        </div>
      ) : null}
      <p className="lead">{t('verify.lead')}</p>

      <div className={`id-preview${preview ? ' filled' : ''}`}>
        {preview ? <img src={preview} alt="" /> : <Icon name="id" />}
      </div>

      <div className="button-row">
        <button type="button" className="secondary-button" onClick={() => cameraInput.current?.click()}>{preview ? t('verify.retake') : t('verify.take')}</button>
        <button type="button" className="secondary-button" onClick={() => galleryInput.current?.click()}>{t('verify.choose')}</button>
      </div>
      <input ref={cameraInput} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={(event) => void choose(event.target.files?.[0])} />
      <input ref={galleryInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => void choose(event.target.files?.[0])} />

      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <p className="hint">🔒 {t('verify.privacy')}</p>

      {blob ? <MainButton text={busy ? t('verify.uploading') : t('verify.upload')} onClick={() => void upload()} progress={busy} /> : null}
    </main>
  );
}
