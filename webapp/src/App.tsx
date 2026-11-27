// Корень Mini App: загрузка сессии → шлюз (для регулируемых товаров) → экраны по стеку навигации
import { lazy, Suspense, useEffect } from 'react';
import { ErrorBlock, Loading } from './components/common';
import { I18nProvider, type Locale } from './i18n';
import { NavProvider, useNav, type Route } from './nav';
import { CartPage } from './pages/Cart';
import { Checkout } from './pages/Checkout';
import { Gate } from './pages/Gate';
import { Home } from './pages/Home';
import { OrderPlaced } from './pages/OrderPlaced';
import { Orders } from './pages/Orders';
import { Privacy } from './pages/Privacy';
import { ProductPage } from './pages/Product';
import { Profile } from './pages/Profile';
import { Verify } from './pages/Verify';
import { CartProvider } from './state/cart';
import { SessionProvider, useSession, useSessionLoader } from './state/session';
import { initData, startParam } from './telegram/webapp';

// Экраны покупателя — в основной сборке: при ленивой подгрузке React прячет старый экран без очистки эффектов,
// и нативная кнопка Telegram успела бы сработать за прежний экран. Лениво грузится только админка —
// в неё входят из профиля, где главной кнопки нет.
const Admin = lazy(() => import('./pages/admin/AdminRoutes').then((module) => ({ default: module.AdminRoutes })));

// Первый экран: из ссылки t.me/<бот>/shop?startapp=… или из кнопки бота ?screen=…
function initialRoute(): Route {
  let param = startParam();
  try {
    param = new URLSearchParams(window.location.search).get('screen') ?? param;
  } catch {
    // адресная строка недоступна — берём только startapp
  }
  if (param?.startsWith('product_')) return { name: 'product', id: param.slice('product_'.length) };
  if (param === 'orders') return { name: 'orders' };
  if (param === 'cart') return { name: 'cart' };
  if (param === 'admin') return { name: 'admin' };
  if (param === 'admin-checks') return { name: 'admin-checks' };
  return { name: 'home' };
}

function Screens() {
  const { route } = useNav();
  const { me, shop } = useSession();

  useEffect(() => {
    document.title = shop.name;
  }, [shop.name]);

  const isAdmin = route.name === 'admin' || route.name.startsWith('admin-');
  if (shop.regulated && !me.gate.confirmed && !(isAdmin && me.isOwner) && route.name !== 'privacy') return <Gate />;

  let screen;
  switch (route.name) {
    case 'home': screen = <Home initialCategory={route.category} />; break;
    case 'product': screen = <ProductPage key={route.id} id={route.id} />; break;
    case 'cart': screen = <CartPage />; break;
    case 'checkout': screen = <Checkout />; break;
    case 'placed': screen = <OrderPlaced number={route.number} awaitingAge={route.awaitingAge} />; break;
    case 'orders': screen = <Orders />; break;
    case 'verify': screen = <Verify returnTo={route.returnTo} />; break;
    case 'profile': screen = <Profile />; break;
    case 'privacy': screen = <Privacy />; break;
    default: screen = <Admin route={route} />;
  }
  return <Suspense fallback={<Loading />}>{screen}</Suspense>;
}

export function App() {
  const { state, reload } = useSessionLoader();

  if (!initData()) {
    return (
      <main className="page">
        <div className="state-block"><p>Open this store from the Telegram bot.</p></div>
      </main>
    );
  }
  if (state.status === 'loading') return <Loading label="Loading…" />;
  if (state.status === 'error') return <ErrorBlock error={state.error} onRetry={() => void reload()} />;

  const locale: Locale = state.shop.locale === 'ru' ? 'ru' : 'en';
  return (
    <I18nProvider locale={locale}>
      <SessionProvider initialMe={state.me} shop={state.shop}>
        <CartProvider>
          <NavProvider initial={initialRoute()}>
            <Screens />
          </NavProvider>
        </CartProvider>
      </SessionProvider>
    </I18nProvider>
  );
}
