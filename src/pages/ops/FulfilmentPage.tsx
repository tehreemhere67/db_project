import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Divider,
  Drawer,
  Input,
  InputNumber,
  Select,
  Space,
  Table,
  Typography,
} from 'antd';
import { api } from '@/api';
import type { OrderSummary } from '@/types';
import { DeliveryStatusTag, OrderStatusTag, PageHeader, formatDate } from '@/components/ui';

interface LineState {
  batchId?: number;
  quantity: number;
}

const NEXT_DELIVERY: Record<string, string | null> = {
  Pending: 'Out for Delivery',
  'Out for Delivery': 'Delivered',
  Delivered: null,
};

export default function FulfilmentPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<OrderSummary | null>(null);
  const [deliveryPerson, setDeliveryPerson] = useState('');
  const [lines, setLines] = useState<Record<number, LineState>>({});

  const { data: confirmed } = useQuery({
    queryKey: ['orders', 'confirmed'],
    queryFn: () => api.listOrders({ status: 'Confirmed' }),
  });
  const { data: partial } = useQuery({
    queryKey: ['orders', 'partial'],
    queryFn: () => api.listOrders({ status: 'Partially Fulfilled' }),
  });

  const orders = useMemo(
    () => [...(confirmed ?? []), ...(partial ?? [])].sort((a, b) => a.orderId - b.orderId),
    [confirmed, partial],
  );

  const { data: detail } = useQuery({
    queryKey: ['order', selected?.orderId],
    queryFn: () => api.getOrder(selected!.orderId),
    enabled: !!selected,
  });

  const { data: batches } = useQuery({ queryKey: ['batches'], queryFn: () => api.listBatches() });
  const { data: dispatches } = useQuery({
    queryKey: ['dispatches', selected?.orderId],
    queryFn: () => api.listDispatches(selected!.orderId),
    enabled: !!selected,
  });

  useEffect(() => {
    if (!detail) return;
    const next: Record<number, LineState> = {};
    for (const item of detail.items) {
      if (item.qtyOutstanding > 0) next[item.orderItemId] = { quantity: item.qtyOutstanding };
    }
    setLines(next);
  }, [detail]);

  const eligibleBatches = (productId: number, warehouseId: number) => {
    const today = new Date().toISOString().slice(0, 10);
    return (batches ?? []).filter(
      (batch) =>
        batch.productId === productId &&
        batch.warehouseId === warehouseId &&
        batch.expiryDate > today &&
        batch.availableQuantity > 0,
    );
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
    queryClient.invalidateQueries({ queryKey: ['batches'] });
    queryClient.invalidateQueries({ queryKey: ['dispatches'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const dispatchMutation = useMutation({
    mutationFn: () => {
      const items = Object.entries(lines)
        .filter(([, line]) => line.batchId && line.quantity > 0)
        .map(([orderItemId, line]) => ({
          orderItemId: Number(orderItemId),
          batchId: line.batchId!,
          quantity: line.quantity,
        }));
      return api.createDispatch(selected!.orderId, deliveryPerson, items);
    },
    onSuccess: (dispatch) => {
      message.success(`Dispatch #${dispatch.dispatchId} created - stock has been reduced`);
      setDeliveryPerson('');
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['order', selected?.orderId] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const deliveryMutation = useMutation({
    mutationFn: ({ dispatchId, status }: { dispatchId: number; status: 'Pending' | 'Out for Delivery' | 'Delivered' }) =>
      api.updateDeliveryStatus(dispatchId, status),
    onSuccess: () => {
      message.success('Delivery status updated');
      invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const canDispatch =
    detail && deliveryPerson.trim().length > 0 && Object.values(lines).some((line) => line.batchId);

  return (
    <>
      <PageHeader
        title="Fulfilment & Dispatch"
        subtitle="Confirmed and partially fulfilled orders waiting for stock allocation. Each dispatch item takes quantity from one batch."
      />

      <Table
        rowKey="orderId"
        dataSource={orders}
        columns={[
          { title: 'Order', dataIndex: 'orderId', render: (v: number) => `#${v}` },
          { title: 'Customer', dataIndex: 'customerName' },
          { title: 'Warehouse', dataIndex: 'warehouseName' },
          { title: 'Date', dataIndex: 'orderDate', render: formatDate },
          { title: 'Status', dataIndex: 'orderStatus', render: (v) => <OrderStatusTag status={v} /> },
          {
            title: 'Outstanding',
            key: 'outstanding',
            align: 'right',
            render: (_, record) => (
              <Typography.Text type={record.qtyOutstanding > 0 ? 'warning' : 'success'}>
                {record.qtyOutstanding} of {record.qtyOrdered}
              </Typography.Text>
            ),
          },
          {
            title: '',
            key: 'dispatch',
            render: (_, record) => (
              <Button size="small" type="primary" onClick={() => setSelected(record)}>
                Dispatch
              </Button>
            ),
          },
        ]}
        pagination={{ pageSize: 10, showSizeChanger: false }}
        locale={{ emptyText: 'No confirmed orders waiting for dispatch' }}
      />

      <Drawer
        title={selected ? `Allocate stock for order #${selected.orderId}` : 'Allocate stock'}
        width={820}
        open={!!selected}
        onClose={() => setSelected(null)}
      >
        {detail ? (
          <>
            <Typography.Paragraph>
              <strong>{detail.summary.customerName}</strong> — {detail.summary.warehouseName}
              <br />
              <span className="muted">
                <OrderStatusTag status={detail.summary.orderStatus} /> Ordered {formatDate(detail.summary.orderDate)}
              </span>
            </Typography.Paragraph>

            <Space style={{ marginBottom: 12 }}>
              <Input
                placeholder="Delivery person"
                value={deliveryPerson}
                onChange={(event) => setDeliveryPerson(event.target.value)}
                style={{ width: 260 }}
              />
              <Button
                type="primary"
                disabled={!canDispatch}
                loading={dispatchMutation.isPending}
                onClick={() => dispatchMutation.mutate()}
              >
                Create dispatch
              </Button>
            </Space>

            <Table
              rowKey="orderItemId"
              size="small"
              pagination={false}
              dataSource={detail.items.filter((item) => item.qtyOutstanding > 0)}
              columns={[
                { title: 'Product', dataIndex: 'productName' },
                { title: 'Outstanding', dataIndex: 'qtyOutstanding', align: 'right' },
                {
                  title: 'Batch',
                  key: 'batch',
                  width: 260,
                  render: (_, item) => (
                    <Select
                      style={{ width: '100%' }}
                      placeholder="Select batch"
                      value={lines[item.orderItemId]?.batchId}
                      onChange={(batchId) =>
                        setLines((current) => ({
                          ...current,
                          [item.orderItemId]: { ...current[item.orderItemId], batchId },
                        }))
                      }
                      options={eligibleBatches(item.productId, detail.summary.warehouseId).map((batch) => ({
                        value: batch.batchId,
                        label: `${batch.batchNumber} · exp ${batch.expiryDate} · ${batch.availableQuantity} units`,
                      }))}
                    />
                  ),
                },
                {
                  title: 'Quantity',
                  key: 'quantity',
                  width: 130,
                  render: (_, item) => (
                    <InputNumber
                      min={1}
                      max={item.qtyOutstanding}
                      value={lines[item.orderItemId]?.quantity}
                      onChange={(value) =>
                        setLines((current) => ({
                          ...current,
                          [item.orderItemId]: {
                            ...current[item.orderItemId],
                            quantity: Number(value ?? 1),
                          },
                        }))
                      }
                    />
                  ),
                },
              ]}
              locale={{ emptyText: 'Every line is fully dispatched' }}
            />

            {detail.items.some((item) => item.qtyOutstanding > 0) ? (
              <Alert
                style={{ marginTop: 12 }}
                type="info"
                showIcon
                message="Partial dispatch is allowed. Any quantity left outstanding keeps the order Partially Fulfilled."
              />
            ) : null}

            <Divider />
            <Card size="small" title="Dispatches for this order">
              <Table
                rowKey="dispatchId"
                size="small"
                pagination={false}
                dataSource={dispatches ?? []}
                columns={[
                  { title: 'Dispatch', dataIndex: 'dispatchId', render: (v: number) => `#${v}` },
                  { title: 'Date', dataIndex: 'dispatchDate', render: formatDate },
                  { title: 'Delivery person', dataIndex: 'deliveryPerson' },
                  { title: 'Items', key: 'items', align: 'right', render: (_, d) => d.items.length },
                  { title: 'Status', dataIndex: 'deliveryStatus', render: (v) => <DeliveryStatusTag status={v} /> },
                  {
                    title: 'Action',
                    key: 'action',
                    render: (_, dispatch) => {
                      const next = NEXT_DELIVERY[dispatch.deliveryStatus];
                      if (!next) return <span className="muted">Delivered</span>;
                      return (
                        <Button
                          size="small"
                          onClick={() =>
                            deliveryMutation.mutate({
                              dispatchId: dispatch.dispatchId,
                              status: next as 'Out for Delivery' | 'Delivered',
                            })
                          }
                        >
                          Mark {next}
                        </Button>
                      );
                    },
                  },
                ]}
                locale={{ emptyText: 'No dispatches yet' }}
              />
            </Card>
          </>
        ) : null}
      </Drawer>
    </>
  );
}
