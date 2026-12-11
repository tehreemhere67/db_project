import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Drawer, Table, Tag, Typography } from 'antd';
import { useCurrentUser } from '@/session';
import { api } from '@/api';
import type { OrderSummary } from '@/types';
import {
  OrderStatusTag,
  PageHeader,
  formatDate,
  formatMoney,
} from '@/components/ui';

export default function MyOrdersPage() {
  const user = useCurrentUser();
  const [selected, setSelected] = useState<OrderSummary | null>(null);

  const { data: orders, isLoading } = useQuery({
    queryKey: ['orders', 'mine', user.repId],
    queryFn: () => api.listOrders({ repId: user.repId }),
  });

  const { data: detail } = useQuery({
    queryKey: ['order', selected?.orderId],
    queryFn: () => api.getOrder(selected!.orderId),
    enabled: !!selected,
  });

  return (
    <>
      <PageHeader
        title="My Orders"
        subtitle="Status and history of the orders you have booked. Confirmed orders are picked up by the warehouse team."
      />

      <Table
        rowKey="orderId"
        loading={isLoading}
        dataSource={orders}
        columns={[
          { title: 'Order', dataIndex: 'orderId', render: (v: number) => `#${v}` },
          { title: 'Customer', dataIndex: 'customerName' },
          { title: 'Date', dataIndex: 'orderDate', render: formatDate },
          { title: 'Warehouse', dataIndex: 'warehouseName' },
          { title: 'Status', dataIndex: 'orderStatus', render: (v) => <OrderStatusTag status={v} /> },
          { title: 'Items', dataIndex: 'itemCount', align: 'right' },
          { title: 'Total', dataIndex: 'orderTotal', align: 'right', render: (v: number) => formatMoney(v) },
          {
            title: 'Dispatched',
            key: 'progress',
            align: 'right',
            render: (_, record) =>
              record.qtyOrdered ? `${record.qtyDispatched}/${record.qtyOrdered}` : '—',
          },
          {
            title: '',
            key: 'view',
            render: (_, record) => (
              <Button size="small" onClick={() => setSelected(record)}>
                View
              </Button>
            ),
          },
        ]}
        pagination={{ pageSize: 10, showSizeChanger: false }}
      />

      <Drawer
        title={selected ? `Order #${selected.orderId}` : 'Order'}
        width={720}
        open={!!selected}
        onClose={() => setSelected(null)}
      >
        {detail ? (
          <>
            <Typography.Paragraph>
              <strong>{detail.summary.customerName}</strong> — {detail.summary.warehouseName}
              <br />
              <span className="muted">
                Booked {formatDate(detail.summary.orderDate)} by {detail.summary.repName} ·{' '}
                <OrderStatusTag status={detail.summary.orderStatus} />
              </span>
              {detail.summary.rejectionReason ? (
                <>
                  <br />
                  <Typography.Text type="danger">
                    Rejection reason: {detail.summary.rejectionReason}
                  </Typography.Text>
                </>
              ) : null}
            </Typography.Paragraph>

            <Table
              rowKey="orderItemId"
              size="small"
              pagination={false}
              dataSource={detail.items}
              columns={[
                { title: 'Product', dataIndex: 'productName' },
                { title: 'Qty', dataIndex: 'quantity', align: 'right' },
                { title: 'Unit price', dataIndex: 'unitPrice', align: 'right', render: (v: number) => formatMoney(v) },
                { title: 'Line total', dataIndex: 'lineTotal', align: 'right', render: (v: number) => formatMoney(v) },
                {
                  title: 'Dispatched',
                  key: 'progress',
                  align: 'right',
                  render: (_, item) => (
                    <Tag color={item.qtyOutstanding === 0 ? 'green' : 'orange'}>
                      {item.qtyDispatched}/{item.quantity}
                    </Tag>
                  ),
                },
              ]}
            />

            <div style={{ marginTop: 12, textAlign: 'right' }}>
              <Typography.Title level={5} style={{ margin: 0 }}>
                Total {formatMoney(detail.summary.orderTotal)}
              </Typography.Title>
            </div>
          </>
        ) : null}
      </Drawer>
    </>
  );
}
