// Общая подготовка тестов: очистка DOM после каждого теста, initData для клиента API
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';

beforeEach(() => {
  sessionStorage.setItem('tg-shop.dev-init-data', 'user=%7B%22id%22%3A1%7D&auth_date=1&hash=test');
});

afterEach(() => {
  cleanup();
});
