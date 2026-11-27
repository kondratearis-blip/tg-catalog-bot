// Чек-лист запуска: те же пункты, что в docs/legal/canada-vaping.md; отметка сохраняется сразу
import { useState } from 'react';
import { api } from '../../api/client';
import { ErrorBlock, Loading, TopBar } from '../../components/common';
import { dateTime } from '../../format';
import { haptic } from '../../telegram/webapp';
import { useAdminText } from './text';
import type { ChecklistState } from './types';
import { useAdminData } from './useAdminData';

export function Checklist() {
  const { a, locale } = useAdminText();
  const { data, setData, error, reload } = useAdminData<{ ok: true; checklist: ChecklistState }>('/admin/checklist');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');

  if (error) return <ErrorBlock error={error} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  const done = data.checklist.items.filter((item) => item.confirmed).length;

  async function mark(id: string, confirmed: boolean, note: string) {
    setBusy(id);
    try {
      setData(await api.post<{ ok: true; checklist: ChecklistState }>('/admin/checklist', { id, confirmed, note }));
      haptic.select();
    } finally {
      setBusy('');
    }
  }

  return (
    <main className="page admin">
      <TopBar title={a('checklist')} />
      <p className="lead">{a('checklistLead')}</p>
      <p className="hint">{a('checklistInfo', { done, total: data.checklist.items.length })}</p>
      <ol className="checklist">
        {data.checklist.items.map((item) => {
          const note = notes[item.id] ?? item.note;
          return (
            <li key={item.id} className={item.confirmed ? 'done' : ''}>
              <label className="check-row">
                <input type="checkbox" checked={item.confirmed} disabled={busy === item.id} onChange={(event) => void mark(item.id, event.target.checked, note)} />
                <span>{item.title}</span>
              </label>
              <input className="note-input" value={note} placeholder={a('note')} maxLength={300} onChange={(event) => setNotes({ ...notes, [item.id]: event.target.value })} onBlur={() => { if (note !== item.note) void mark(item.id, item.confirmed, note); }} />
              {item.at ? <small className="hint">{dateTime(item.at, locale)}</small> : null}
            </li>
          );
        })}
      </ol>
    </main>
  );
}
