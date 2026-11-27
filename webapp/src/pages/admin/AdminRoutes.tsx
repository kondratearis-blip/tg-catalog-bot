// Админка владельца: экраны по маршруту; не владельцу — отказ (сервер всё равно отвечает 403)
import type { Route } from '../../nav';
import { useSession } from '../../state/session';
import { TopBar } from '../../components/common';
import { AgeChecks } from './AgeChecks';
import { CatalogAdmin } from './CatalogAdmin';
import { Checklist } from './Checklist';
import { Compliance } from './Compliance';
import { Dashboard } from './Dashboard';
import { OrderDetail } from './OrderDetail';
import { ProductEdit } from './ProductEdit';
import { useAdminText } from './text';

export function AdminRoutes({ route }: { route: Route }) {
  const { me } = useSession();
  const { a } = useAdminText();
  if (!me.isOwner) {
    return (
      <main className="page">
        <TopBar title={a('title')} />
        <div className="state-block"><p>{a('onlyOwner')}</p></div>
      </main>
    );
  }
  switch (route.name) {
    case 'admin-order': return <OrderDetail number={route.number} />;
    case 'admin-checks': return <AgeChecks />;
    case 'admin-catalog': return <CatalogAdmin />;
    case 'admin-product': return <ProductEdit id={route.id} />;
    case 'admin-compliance': return <Compliance />;
    case 'admin-checklist': return <Checklist />;
    default: return <Dashboard />;
  }
}
