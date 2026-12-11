import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Select, Table, Tag } from 'antd';
import { api } from '@/api';
import { ExpiryTag, PageHeader, formatMoney } from '@/components/ui';

export default function ProductCataloguePage() {
  const [warehouseId, setWarehouseId] = useState<number | undefined>(undefined);

  const { data: products, isLoading } = useQuery({ queryKey: ['products'], queryFn: () => api.listProducts() });
  const { data: warehouses } = useQuery({ queryKey: ['warehouses'], queryFn: () => api.listWarehouses() });
  const { data: batches } = useQuery({ queryKey: ['batches'], queryFn: () => api.listBatches() });

  const currentWarehouse = warehouseId ?? warehouses?.[0]?.warehouseId;

  const stockByProduct = useMemo(() => {
    const map = new Map<number, { saleable: number; nearestExpiry: string | null; qty: number }>();
    const today = new Date().toISOString().slice(0, 10);
    for (const batch of batches ?? []) {
      if (batch.warehouseId !== currentWarehouse) continue;
      const entry = map.get(batch.productId) ?? { saleable: 0, nearestExpiry: null, qty: 0 };
      entry.qty += batch.availableQuantity;
      if (batch.expiryDate > today) {
        entry.saleable += batch.availableQuantity;
        if (!entry.nearestExpiry || batch.expiryDate < entry.nearestExpiry) entry.nearestExpiry = batch.expiryDate;
      }
      map.set(batch.productId, entry);
    }
    return map;
  }, [batches, currentWarehouse]);

  return (
    <>
      <PageHeader
        title="Product Catalogue"
        subtitle="Browse products, prices and the stock currently available in a warehouse."
        extra={
          <Select
            value={currentWarehouse}
            onChange={setWarehouseId}
            style={{ width: 240 }}
            options={(warehouses ?? []).map((w) => ({ value: w.warehouseId, label: w.warehouseName }))}
          />
        }
      />
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Availability shown here is non-expired saleable stock. Expired batches are never offered for dispatch."
      />
      <Table
        rowKey="productId"
        loading={isLoading}
        dataSource={products}
        pagination={false}
        columns={[
          { title: 'ID', dataIndex: 'productId', width: 70 },
          { title: 'Product', dataIndex: 'productName' },
          {
            title: 'Category',
            dataIndex: 'category',
            render: (value: string) => <Tag color={value === 'Pharmaceutical' ? 'geekblue' : 'cyan'}>{value}</Tag>,
          },
          { title: 'Unit price', dataIndex: 'unitPrice', align: 'right', render: (value: number) => formatMoney(value) },
          {
            title: 'Saleable quantity',
            key: 'saleable',
            align: 'right',
            render: (_, record) => {
              const stock = stockByProduct.get(record.productId);
              const saleable = stock?.saleable ?? 0;
              return saleable > 0 ? <Tag color="green">{saleable}</Tag> : <Tag color="red">Out of stock</Tag>;
            },
          },
          {
            title: 'Nearest expiry',
            key: 'expiry',
            render: (_, record) => {
              const stock = stockByProduct.get(record.productId);
              if (!stock?.nearestExpiry) return <span className="muted">—</span>;
              const days = Math.ceil((new Date(stock.nearestExpiry).getTime() - Date.now()) / 86_400_000);
              return <ExpiryTag days={days} status={days <= 0 ? 'Expired' : days <= 90 ? 'Near Expiry' : 'OK'} />;
            },
          },
        ]}
      />
    </>
  );
}
