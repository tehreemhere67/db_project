import { Button, Card, Space, Table, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '@/api';
import { useCurrentUser } from '@/session';
import { OrderStatusTag, PageHeader, ReturnStatusTag, StatCard, formatDate, formatMoney } from '@/components/ui';

export default function DashboardPage() {
  const user = useCurrentUser();
  const navigate = useNavigate();

  const { data: stats } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.dashboard() });
  const { data: orders } = useQuery({
    queryKey: ['orders', 'dashboard'],
    queryFn: () => api.listOrders(user.role === 'SalesRep' ? { repId: user.repId } : undefined),
  });
  const { data: returns } = useQuery({
    queryKey: ['returns', 'dashboard'],
    queryFn: () => api.listReturns({ status: 'Pending' }),
    enabled: user.role === 'Admin' || user.role === 'Returns',
  });

  const myOrders = orders ?? [];
  const pending = myOrders.filter((o) => o.orderStatus === 'Pending');

  return (
    <div className="section-stack">
      <PageHeader
        title={`Welcome, ${user.displayName}`}
        subtitle="Sales and distribution operations at a glance."
        extra={
          <Space wrap>
            {user.role === 'SalesRep' ? (
              <>
                <Button type="primary" onClick={() => navigate('/sales/orders/new')}>
                  Book an order
                </Button>
                <Button onClick={() => navigate('/sales/orders')}>My orders</Button>
              </>
            ) : null}
            {user.role === 'Ops' ? (
              <>
                <Button type="primary" onClick={() => navigate('/ops/orders')}>
                  Review pending orders
                </Button>
                <Button onClick={() => navigate('/ops/fulfilment')}>Create dispatch</Button>
              </>
            ) : null}
            {user.role === 'Returns' ? (
              <Button type="primary" onClick={() => navigate('/returns')}>
                Process returns
              </Button>
            ) : null}
            {user.role === 'Admin' ? (
              <Button type="primary" onClick={() => navigate('/admin/customers')}>
                Manage customers
              </Button>
            ) : null}
          </Space>
        }
      />

      <div className="stat-grid">
        {user.role === 'Admin' ? (
          <>
            <StatCard title="Customers" value={stats?.customers ?? 0} hint={`${stats?.activeCustomers ?? 0} active`} onClick={() => navigate('/admin/customers')} />
            <StatCard title="Products" value={stats?.products ?? 0} hint="Catalogue items" onClick={() => navigate('/admin/catalogue')} />
            <StatCard title="Low stock" value={stats?.lowStock ?? 0} hint="Below reorder level" onClick={() => navigate('/reports')} />
            <StatCard title="Pending orders" value={stats?.pendingOrders ?? 0} hint="Awaiting confirmation" />
            <StatCard title="Pending returns" value={stats?.pendingReturns ?? 0} hint="Awaiting review" />
          </>
        ) : null}
        {user.role === 'SalesRep' ? (
          <>
            <StatCard title="My orders" value={myOrders.length} hint="All time" />
            <StatCard title="Pending" value={pending.length} hint="Awaiting confirmation" />
            <StatCard title="Completed" value={myOrders.filter((o) => o.orderStatus === 'Completed').length} hint="Fully delivered" />
          </>
        ) : null}
        {user.role === 'Ops' ? (
          <>
            <StatCard title="Pending orders" value={stats?.pendingOrders ?? 0} onClick={() => navigate('/ops/orders')} />
            <StatCard title="Confirmed" value={stats?.confirmedOrders ?? 0} hint="Ready to dispatch" onClick={() => navigate('/ops/fulfilment')} />
            <StatCard title="Partially fulfilled" value={stats?.partialOrders ?? 0} hint="Dispatches outstanding" onClick={() => navigate('/ops/fulfilment')} />
            <StatCard title="Near-expiry batches" value={stats?.nearExpiryBatches ?? 0} hint="Within 90 days" onClick={() => navigate('/ops/inventory')} />
          </>
        ) : null}
        {user.role === 'Returns' ? (
          <>
            <StatCard title="Pending returns" value={stats?.pendingReturns ?? 0} onClick={() => navigate('/returns')} />
            <StatCard title="Near-expiry batches" value={stats?.nearExpiryBatches ?? 0} hint="Restock risk" />
          </>
        ) : null}
      </div>

      {user.role === 'Admin' || user.role === 'Ops' ? (
        <Card
          title="Orders needing attention"
          extra={<Button onClick={() => navigate(user.role === 'Ops' ? '/ops/orders' : '/reports')}>Open</Button>}
        >
          <Table
            size="small"
            rowKey="orderId"
            pagination={false}
            dataSource={myOrders.filter((o) => ['Pending', 'Confirmed', 'Partially Fulfilled'].includes(o.orderStatus)).slice(0, 6)}
            columns={[
              { title: 'Order', dataIndex: 'orderId', render: (v: number) => `#${v}` },
              { title: 'Customer', dataIndex: 'customerName' },
              { title: 'Rep', dataIndex: 'repName' },
              { title: 'Date', dataIndex: 'orderDate', render: formatDate },
              { title: 'Status', dataIndex: 'orderStatus', render: (v) => <OrderStatusTag status={v} /> },
              { title: 'Outstanding', dataIndex: 'qtyOutstanding', align: 'right' },
              { title: 'Total', dataIndex: 'orderTotal', align: 'right', render: (v: number) => formatMoney(v) },
            ]}
            locale={{ emptyText: 'Nothing waiting' }}
          />
        </Card>
      ) : null}

      {user.role === 'Returns' || user.role === 'Admin' ? (
        <Card title="Returns awaiting review" extra={<Button onClick={() => navigate('/returns')}>Open</Button>}>
          <Table
            size="small"
            rowKey="returnId"
            pagination={false}
            dataSource={(returns ?? []).slice(0, 6)}
            columns={[
              { title: 'Return', dataIndex: 'returnId', render: (v: number) => `#${v}` },
              { title: 'Order', dataIndex: 'orderId', render: (v: number) => `#${v}` },
              { title: 'Customer', dataIndex: 'customerName' },
              { title: 'Date', dataIndex: 'returnDate', render: formatDate },
              { title: 'Status', dataIndex: 'returnStatus', render: (v) => <ReturnStatusTag status={v} /> },
              { title: 'Qty', dataIndex: 'qtyReturned', align: 'right' },
            ]}
            locale={{ emptyText: 'No pending returns' }}
          />
        </Card>
      ) : null}

      {user.role === 'SalesRep' ? (
        <Card title="My recent orders" extra={<Button onClick={() => navigate('/sales/orders')}>Open</Button>}>
          <Table
            size="small"
            rowKey="orderId"
            pagination={false}
            dataSource={myOrders.slice(0, 6)}
            columns={[
              { title: 'Order', dataIndex: 'orderId', render: (v: number) => `#${v}` },
              { title: 'Customer', dataIndex: 'customerName' },
              { title: 'Date', dataIndex: 'orderDate', render: formatDate },
              { title: 'Status', dataIndex: 'orderStatus', render: (v) => <OrderStatusTag status={v} /> },
              { title: 'Total', dataIndex: 'orderTotal', align: 'right', render: (v: number) => formatMoney(v) },
            ]}
          />
        </Card>
      ) : null}

      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        Data flows through the API layer; business rules are enforced by the PostgreSQL constraints, triggers and stored procedures.
      </Typography.Text>
    </div>
  );
}
