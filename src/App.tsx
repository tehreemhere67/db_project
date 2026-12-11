import { Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { UserRole } from '@/types';
import { useSession } from '@/session';
import AppLayout from '@/layout/AppLayout';
import LoginPage from '@/pages/LoginPage';
import DashboardPage from '@/pages/DashboardPage';
import CustomersAdminPage from '@/pages/admin/CustomersAdminPage';
import RepsAdminPage from '@/pages/admin/RepsAdminPage';
import AssignmentsAdminPage from '@/pages/admin/AssignmentsAdminPage';
import CatalogueAdminPage from '@/pages/admin/CatalogueAdminPage';
import MyCustomersPage from '@/pages/sales/MyCustomersPage';
import ProductCataloguePage from '@/pages/sales/ProductCataloguePage';
import BookOrderPage from '@/pages/sales/BookOrderPage';
import MyOrdersPage from '@/pages/sales/MyOrdersPage';
import PendingOrdersPage from '@/pages/ops/PendingOrdersPage';
import FulfilmentPage from '@/pages/ops/FulfilmentPage';
import DispatchRegisterPage from '@/pages/ops/DispatchRegisterPage';
import InventoryPage from '@/pages/ops/InventoryPage';
import ReturnsPage from '@/pages/returns/ReturnsPage';
import ReturnDetailPage from '@/pages/returns/ReturnDetailPage';
import ReportsPage from '@/pages/reports/ReportsPage';
import NotFoundPage from '@/pages/NotFoundPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user } = useSession();
  return user ? <>{children}</> : <Navigate to="/login" replace />;
}

function RequireRole({ roles, children }: { roles: UserRole[]; children: ReactNode }) {
  const { user } = useSession();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />

        <Route path="/admin/customers" element={<RequireRole roles={['Admin']}><CustomersAdminPage /></RequireRole>} />
        <Route path="/admin/reps" element={<RequireRole roles={['Admin']}><RepsAdminPage /></RequireRole>} />
        <Route path="/admin/assignments" element={<RequireRole roles={['Admin']}><AssignmentsAdminPage /></RequireRole>} />
        <Route path="/admin/catalogue" element={<RequireRole roles={['Admin']}><CatalogueAdminPage /></RequireRole>} />

        <Route path="/sales/customers" element={<RequireRole roles={['SalesRep']}><MyCustomersPage /></RequireRole>} />
        <Route path="/sales/catalogue" element={<RequireRole roles={['SalesRep']}><ProductCataloguePage /></RequireRole>} />
        <Route path="/sales/orders" element={<RequireRole roles={['SalesRep']}><MyOrdersPage /></RequireRole>} />
        <Route path="/sales/orders/new" element={<RequireRole roles={['SalesRep']}><BookOrderPage /></RequireRole>} />

        <Route path="/ops/orders" element={<RequireRole roles={['Ops']}><PendingOrdersPage /></RequireRole>} />
        <Route path="/ops/fulfilment" element={<RequireRole roles={['Ops']}><FulfilmentPage /></RequireRole>} />
        <Route path="/ops/dispatches" element={<RequireRole roles={['Ops']}><DispatchRegisterPage /></RequireRole>} />
        <Route path="/ops/inventory" element={<RequireRole roles={['Ops']}><InventoryPage /></RequireRole>} />

        <Route path="/returns" element={<RequireRole roles={['Returns']}><ReturnsPage /></RequireRole>} />
        <Route path="/returns/:returnId" element={<RequireRole roles={['Returns']}><ReturnDetailPage /></RequireRole>} />

        <Route path="/reports" element={<RequireRole roles={['Admin', 'Ops', 'Returns']}><ReportsPage /></RequireRole>} />

        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
