// Главная кнопка экрана: внутри Telegram — нативная MainButton, в браузере — кнопка внизу страницы
import { useEffect, useRef } from 'react';
import { haptic, insideTelegram, webApp } from '../telegram/webapp';

interface Props {
  text: string;
  onClick(): void;
  disabled?: boolean;
  progress?: boolean;
}

export function MainButton({ text, onClick, disabled = false, progress = false }: Props) {
  const handler = useRef(onClick);
  handler.current = onClick;
  const native = insideTelegram();

  useEffect(() => {
    const app = webApp();
    if (!native || !app) return;
    const button = app.MainButton;
    const click = () => {
      haptic.tap();
      handler.current();
    };
    button.onClick(click);
    return () => {
      button.offClick(click);
      button.hideProgress();
      button.hide();
    };
  }, [native]);

  useEffect(() => {
    const app = webApp();
    if (!native || !app) return;
    const button = app.MainButton;
    button.setParams({ text, is_active: !disabled && !progress, is_visible: true });
    if (progress) button.showProgress(false);
    else button.hideProgress();
  }, [native, text, disabled, progress]);

  if (native) return null;
  return (
    <div className="main-button-bar">
      <button type="button" className="main-button" onClick={() => onClick()} disabled={disabled || progress} aria-busy={progress}>
        {progress ? <span className="spinner" aria-hidden="true" /> : null}
        <span>{text}</span>
      </button>
    </div>
  );
}
