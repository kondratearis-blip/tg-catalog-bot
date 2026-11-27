// Оптимистичная корзина и стек навигации без дублей
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Cart } from '../api/types';
import { NavProvider, useNav } from '../nav';
import { withQuantity } from '../state/cart';

const cart: Cart = {
  ok: true,
  lines: [
    { productId: 'a', variantId: '1', title: 'A', variantTitle: '', photo: null, price: 1499, quantity: 2, sum: 2998, available: true },
    { productId: 'b', variantId: '1', title: 'B', variantTitle: '', photo: null, price: 1999, quantity: 1, sum: 1999, available: false },
  ],
  count: 2,
  itemsTotal: 2998,
  minOrder: 0,
  unavailableCount: 1,
};

describe('withQuantity', () => {
  it('меняет количество и пересчитывает суммы без недоступных позиций', () => {
    const next = withQuantity(cart, 'a', '1', 3);
    expect(next.lines[0]).toMatchObject({ quantity: 3, sum: 4497 });
    expect([next.count, next.itemsTotal]).toEqual([3, 4497]);
  });
  it('0 убирает позицию', () => {
    const next = withQuantity(cart, 'a', '1', 0);
    expect(next.lines.map((line) => line.productId)).toEqual(['b']);
    expect([next.count, next.itemsTotal]).toEqual([0, 0]);
  });
});

function Probe() {
  const nav = useNav();
  return (
    <div>
      <span data-testid="depth">{nav.depth}</span>
      <button type="button" onClick={() => nav.push({ name: 'cart' })}>cart</button>
      <button type="button" onClick={() => nav.push({ name: 'product', id: 'x' })}>product</button>
    </div>
  );
}

describe('NavProvider', () => {
  it('повторное нажатие не кладёт тот же экран второй раз', () => {
    render(<NavProvider initial={{ name: 'home' }}><Probe /></NavProvider>);
    act(() => {
      screen.getByText('cart').click();
      screen.getByText('cart').click();
    });
    expect(screen.getByTestId('depth').textContent).toBe('2');
    act(() => screen.getByText('product').click());
    expect(screen.getByTestId('depth').textContent).toBe('3');
  });
});
