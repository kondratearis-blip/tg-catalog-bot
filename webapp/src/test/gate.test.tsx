// Шлюз: возраст по выбранной провинции, отказ для закрытой провинции, неверная дата
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Me, Shop } from '../api/types';
import { I18nProvider } from '../i18n';
import { Gate } from '../pages/Gate';
import { SessionProvider } from '../state/session';

const me: Me = {
  ok: true,
  user: { id: 1, firstName: 'Alex', username: null, languageCode: 'en' },
  isOwner: false,
  regulated: true,
  gate: { confirmed: false, province: null, minAge: null },
  ageStatus: 'unverified',
  ageReason: '',
  contacts: { name: '', phone: '', address: '', city: '', postalCode: '' },
  startParam: null,
};

const shop: Shop = {
  name: 'Northline Vapour', tagline: '', about: '', address: '', hours: '', phone: '', managerUsername: '', links: [],
  currency: 'CAD', locale: 'en', minOrder: 0, cover: null, delivery: [], payment: [], checkoutEnabled: false,
  regulated: {
    sellerLegalName: 'Demo', supportEmail: '', sellerProvince: 'ON', warning: 'WARNING: Vaping products contain nicotine, a highly addictive chemical.', warningAttribution: 'Health Canada',
    provinces: [
      { code: 'ON', name: 'Ontario', minAge: 19, allowed: true },
      { code: 'QC', name: 'Quebec', minAge: 18, allowed: false },
      { code: 'PE', name: 'Prince Edward Island', minAge: 21, allowed: false },
    ],
  },
};

function renderGate() {
  return render(
    <I18nProvider locale="en">
      <SessionProvider initialMe={me} shop={shop}>
        <Gate />
      </SessionProvider>
    </I18nProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Gate', () => {
  it('показывает предупреждение и возраст выбранной провинции', () => {
    renderGate();
    expect(screen.getByRole('note').textContent).toContain('WARNING:');
    expect(screen.getByText(/Adults 19\+ only/)).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'PE' } });
    expect(screen.getByText(/Adults 21\+ only/)).toBeTruthy();
    expect(screen.getByRole('option', { name: /Quebec — not available/ })).toBeTruthy();
  });

  it('без даты рождения запрос не уходит', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderGate();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert').textContent).toBe('Enter a valid date of birth.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('закрытая провинция — экран «не доставляем» с причиной', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, allowed: false, reason: 'prohibited', gate: me.gate }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    renderGate();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'QC' } });
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '1990-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'We don’t deliver to Quebec' })).toBeTruthy());
    expect(screen.getByText('Online sales of vaping products are not permitted in this province.')).toBeTruthy();
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ province: 'QC', birthDate: '1990-01-01' });
    expect((init.headers as Record<string, string>).authorization).toMatch(/^tma /);
  });
});
