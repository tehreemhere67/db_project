import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Drawer,
  Form,
  Input,
  Modal,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { api } from '@/api';
import type { OrderSummary } from '@/types';
import { OrderStatusTag, PageHeader, formatDate, formatMoney } from '@/components/ui';

export default function PendingOrdersPage() {
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<OrderSummary | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [form] = Form.useForm<{ reason: string }>();

  const { data: orders, isLoading } = useQuery({
    queryKey: ['orders', 'pending'],
    queryFn: () => api.listOrders({ status: 'Pending' }),
  });

  const { data: detail } = useQuery({
    queryKey: ['order', selected?.orderId],
    queryFn: () => api.getOrder(selected!.orderId),
    enabled: !!selected,
  });

  const { data: stockChecks } = useQuery({
    queryKey: ['stockcheck', selected?.orderId],
    queryFn: async () => {
      const order = await api.getOrder(selected!.orderId);
      const results = await Promise.all(
        order.items.map(async (item) => ({
          orderItemId: item.orderItemId,
          productName: item.productName,
          requested: item.quantity,
          available: await api.availableStock(item.productId, order.summary.warehouseId),
        })),
      );
      return results;
    },
    enabled: !!selected,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const confirmMutation = useMutation({
    mutationFn: (orderId: number) => api.confirmOrder(orderId),
    onSuccess: () => {
      message.success('Order confirmed - it is now available for dispatch');
      setSelected(null);
      invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ orderId, reason }: { orderId: number; reason: string }) => api.rejectOrder(orderId, reason),
    onSuccess: () => {
      message.success('Order rejected');
      setRejectOpen(false);
      setSelected(null);
      invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const cancelMutation = useMutation({
    mutationFn: (orderId: number) => api.cancelOrder(orderId),
    onSuccess: () => {
      message.success('Order cancelled');
      setSelected(null);
      invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const shortLines = (stockChecks ?? []).filter((check) => check.available < check.requested);

  return (
    <>
      <PageHeader
        title="Pending Orders"
        subtitle="Orders submitted by sales representatives. Confirm after checking stock, or reject with a reason."
      />

      <Table
        rowKey="orderId"
        loading={isLoading}
        dataSource={orders}
        columns={[
          { title: 'Order', dataIndex: 'orderId', render: (v: number) => `#${v}` },
          { title: 'Customer', dataIndex: 'customerName' },
          { title: 'Representative', dataIndex: 'repName' },
          { title: 'Date', dataIndex: 'orderDate', render: formatDate },
          { title: 'Warehouse', dataIndex: 'warehouseName' },
          { title: 'Items', dataIndex: 'itemCount', align: 'right' },
          { title: 'Total', dataIndex: 'orderTotal', align: 'right', render: (v: number) => formatMoney(v) },
          {
            title: '',
            key: 'review',
            render: (_, record) => (
              <Button size="small" type="primary" onClick={() => setSelected(record)}>
                Review
              </Button>
            ),
          },
        ]}
        pagination={{ pageSize: 10, showSizeChanger: false }}
        locale={{ emptyText: 'No pending orders' }}
      />

      <Drawer
        title={selected ? `Review order #${selected.orderId}` : 'Review order'}
        width={760}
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
            </Typography.Paragraph>

            <Table
              rowKey="orderItemId"
              size="small"
              pagination={false}
              dataSource={detail.items}
              columns={[
                { title: 'Product', dataIndex: 'productName' },
                { title: 'Requested', dataIndex: 'quantity', align: 'right' },
                { title: 'Unit price', dataIndex: 'unitPrice', align: 'right', render: (v: number) => formatMoney(v) },
                { title: 'Line total', dataIndex: 'lineTotal', align: 'right', render: (v: number) => formatMoney(v) },
                {
                  title: 'Available (non-expired)',
                  key: 'available',
                  align: 'right',
                  render: (_, item) => {
                    const check = (stockChecks ?? []).find((c) => c.orderItemId === item.orderItemId);
                    if (!check) return '—';
                    return (
                      <Tag color={check.available < check.requested ? 'red' : 'green'}>{check.available}</Tag>
                    );
                  },
                },
              ]}
            />

            {shortLines.length ? (
              <Alert
                type="error"
                showIcon
                style={{ marginTop: 16 }}
                message="Insufficient non-expired stock"
                description={`The database will reject confirmation: ${shortLines
                  .map((line) => `${line.productName} (requested ${line.requested}, available ${line.available})`)
                  .join('; ')}`}
              />
            ) : (
              <Alert
                type="success"
                showIcon
                style={{ marginTop: 16 }}
                message="All requested quantities are available in the selected warehouse."
              />
            )}

            <div style={{ marginTop: 20, display: 'flex', justifyContent: 'flex-end' }}>
              <Space wrap>
                <Button onClick={() => cancelMutation.mutate(selected!.orderId)} loading={cancelMutation.isPending}>
                  Cancel order
                </Button>
                <Button danger onClick={() => setRejectOpen(true)}>
                  Reject
                </Button>
                <Button
                  type="primary"
                  onClick={() => confirmMutation.mutate(selected!.orderId)}
                  loading={confirmMutation.isPending}
                >
                  Confirm order
                </Button>
              </Space>
            </div>
          </>
        ) : null}
      </Drawer>

      <Modal
        title="Reject order"
        open={rejectOpen}
        onCancel={() => setRejectOpen(false)}
        onOk={() =>
          form.validateFields().then(({ reason }) =>
            rejectMutation.mutate({ orderId: selected!.orderId, reason }),
          )
        }
        confirmLoading={rejectMutation.isPending}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="reason"
            label="Reason for rejection"
            rules={[{ required: true, message: 'The database requires a rejection reason' }]}
          >
            <Input.TextArea rows={3} placeholder="For example: credit limit exceeded" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
