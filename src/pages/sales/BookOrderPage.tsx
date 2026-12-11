import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Divider,
  Empty,
  InputNumber,
  Select,
  Space,
  Table,
  Typography,
} from 'antd';
import { DeleteOutlined, PlusOutlined, ShoppingCartOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@/api';
import { useCurrentUser } from '@/session';
import type { OrderLineInput } from '@/types';
import { PageHeader, formatMoney } from '@/components/ui';

interface DraftLine extends OrderLineInput {
  key: number;
}

export default function BookOrderPage() {
  const user = useCurrentUser();
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [customerId, setCustomerId] = useState<number | undefined>(undefined);
  const [warehouseId, setWarehouseId] = useState<number | undefined>(undefined);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [productToAdd, setProductToAdd] = useState<number | undefined>(undefined);
  const [quantityToAdd, setQuantityToAdd] = useState<number>(10);

  const { data: assignments } = useQuery({ queryKey: ['assignments'], queryFn: () => api.listAssignments() });
  const { data: customers } = useQuery({ queryKey: ['customers'], queryFn: () => api.listCustomers() });
  const { data: products } = useQuery({ queryKey: ['products'], queryFn: () => api.listProducts() });
  const { data: warehouses } = useQuery({ queryKey: ['warehouses'], queryFn: () => api.listWarehouses() });
  const { data: inventory } = useQuery({ queryKey: ['inventory'], queryFn: () => api.listInventory() });

  useEffect(() => {
    const preset = searchParams.get('customerId');
    if (preset) setCustomerId(Number(preset));
  }, [searchParams]);

  const myCustomers = useMemo(() => {
    const ids = new Set(
      (assignments ?? [])
        .filter((a) => a.repId === user.repId && a.endDate === null)
        .map((a) => a.customerId),
    );
    return (customers ?? []).filter((c) => ids.has(c.customerId));
  }, [assignments, customers, user.repId]);

  const productById = (id: number) => (products ?? []).find((p) => p.productId === id);

  const saleable = (productId: number, whId: number | undefined) => {
    if (!whId) return 0;
    const row = (inventory ?? []).find((i) => i.productId === productId && i.warehouseId === whId);
    return row?.saleableQuantity ?? 0;
  };

  const total = lines.reduce((sum, line) => sum + (productById(line.productId)?.unitPrice ?? 0) * line.quantity, 0);

  const addLine = () => {
    if (!productToAdd) return message.warning('Select a product first');
    if (quantityToAdd <= 0) return message.warning('Quantity must be a positive number');
    if (lines.some((line) => line.productId === productToAdd)) {
      return message.warning('This product is already on the order — edit its quantity instead');
    }
    setLines((current) => [...current, { key: Date.now(), productId: productToAdd, quantity: quantityToAdd }]);
    setProductToAdd(undefined);
    setQuantityToAdd(10);
  };

  const createOrder = useMutation({
    mutationFn: () =>
      api.createOrder({
        customerId: customerId!,
        repId: user.repId!,
        warehouseId: warehouseId!,
        items: lines.map(({ productId, quantity }) => ({ productId, quantity })),
      }),
    onSuccess: (order) => {
      message.success(`Order #${order.orderId} booked with status Pending`);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      navigate('/sales/orders');
    },
    onError: (error: Error) => message.error(error.message),
  });

  const canSubmit = customerId && warehouseId && lines.length > 0 && !createOrder.isPending;

  return (
    <>
      <PageHeader
        title="Book Order"
        subtitle="Create a sales order with multiple product lines. The unit price is captured from the catalogue at booking time."
        extra={<Button onClick={() => navigate('/sales/orders')}>My orders</Button>}
      />

      <Card title="Order header" style={{ marginBottom: 16 }}>
        <Space size="large" wrap>
          <div>
            <Typography.Text type="secondary">Customer</Typography.Text>
            <Select
              style={{ width: 320, display: 'block' }}
              placeholder="Select one of your customers"
              value={customerId}
              onChange={setCustomerId}
              showSearch
              optionFilterProp="label"
              options={myCustomers.map((c) => ({
                value: c.customerId,
                label: `${c.customerName} (${c.customerType})`,
                disabled: c.status !== 'Active',
              }))}
            />
          </div>
          <div>
            <Typography.Text type="secondary">Fulfilment warehouse</Typography.Text>
            <Select
              style={{ width: 260, display: 'block' }}
              placeholder="Select warehouse"
              value={warehouseId}
              onChange={setWarehouseId}
              options={(warehouses ?? []).map((w) => ({
                value: w.warehouseId,
                label: `${w.warehouseName} — ${w.location}`,
              }))}
            />
          </div>
        </Space>
      </Card>

      <Card title="Order lines" style={{ marginBottom: 16 }}>
        <Space wrap style={{ marginBottom: 16 }}>
          <Select
            style={{ width: 300 }}
            placeholder="Add a product"
            value={productToAdd}
            onChange={setProductToAdd}
            showSearch
            optionFilterProp="label"
            options={(products ?? [])
              .filter((p) => !lines.some((line) => line.productId === p.productId))
              .map((p) => ({
                value: p.productId,
                label: `${p.productName} — ${formatMoney(p.unitPrice)}`,
              }))}
          />
          <InputNumber min={1} value={quantityToAdd} onChange={(value) => setQuantityToAdd(Number(value ?? 1))} />
          <Button icon={<PlusOutlined />} onClick={addLine}>
            Add line
          </Button>
        </Space>

        {lines.length === 0 ? (
          <Empty description="Add at least one product to the order" />
        ) : (
          <Table
            rowKey="key"
            pagination={false}
            dataSource={lines}
            columns={[
              { title: 'Product', key: 'product', render: (_, line) => productById(line.productId)?.productName },
              {
                title: 'Unit price',
                key: 'price',
                align: 'right',
                render: (_, line) => formatMoney(productById(line.productId)?.unitPrice ?? 0),
              },
              {
                title: 'Quantity',
                key: 'quantity',
                width: 150,
                render: (_, line) => (
                  <InputNumber
                    min={1}
                    value={line.quantity}
                    onChange={(value) =>
                      setLines((current) =>
                        current.map((item) =>
                          item.key === line.key ? { ...item, quantity: Number(value ?? 1) } : item,
                        ),
                      )
                    }
                  />
                ),
              },
              {
                title: 'Saleable stock',
                key: 'stock',
                align: 'right',
                render: (_, line) => {
                  const available = saleable(line.productId, warehouseId);
                  return (
                    <Typography.Text type={available < line.quantity ? 'danger' : undefined}>
                      {warehouseId ? available : '—'}
                    </Typography.Text>
                  );
                },
              },
              {
                title: 'Line total',
                key: 'total',
                align: 'right',
                render: (_, line) =>
                  formatMoney((productById(line.productId)?.unitPrice ?? 0) * line.quantity),
              },
              {
                title: '',
                key: 'remove',
                width: 50,
                render: (_, line) => (
                  <Button
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                  />
                ),
              },
            ]}
          />
        )}

        <Divider />
        <div className="row-between">
          <Alert
            type="info"
            showIcon
            style={{ flex: 1, marginRight: 16 }}
            message="Stock is validated when the order is confirmed, so a line can be saved even if stock is currently short."
          />
          <div className="total-line" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
            <Typography.Text type="secondary">Order total</Typography.Text>
            <Typography.Title level={4} style={{ margin: 0 }}>
              {formatMoney(total)}
            </Typography.Title>
          </div>
        </div>

        <Divider />
        <Button
          type="primary"
          size="large"
          icon={<ShoppingCartOutlined />}
          disabled={!canSubmit}
          loading={createOrder.isPending}
          onClick={() => createOrder.mutate()}
        >
          Submit order
        </Button>
      </Card>
    </>
  );
}
