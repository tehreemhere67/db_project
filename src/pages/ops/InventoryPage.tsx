import { useQuery } from '@tanstack/react-query';
import { Alert, Card, Table, Tabs, Tag } from 'antd';
import { api } from '@/api';
import { ExpiryTag, PageHeader } from '@/components/ui';
import { LOW_STOCK_WINDOW_DAYS } from '@/constants';

export default function InventoryPage() {
  const { data: inventory, isLoading: inventoryLoading } = useQuery({
    queryKey: ['inventory'],
    queryFn: () => api.listInventory(),
  });
  const { data: batches, isLoading: batchesLoading } = useQuery({
    queryKey: ['batch-expiry'],
    queryFn: () => api.listBatchExpiry(),
  });
  const { data: lowStock } = useQuery({ queryKey: ['low-stock'], queryFn: () => api.listLowStock() });

  return (
    <>
      <PageHeader
        title="Inventory & Batches"
        subtitle="Stock quantity by warehouse, batch-level expiry status, and products below their reorder level."
      />

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message={`Only non-expired batches can be dispatched. Batches expiring within ${LOW_STOCK_WINDOW_DAYS} days are flagged as near expiry.`}
      />

      <Card>
        <Tabs
          items={[
            {
              key: 'stock',
              label: 'Stock by warehouse',
              children: (
                <Table
                  rowKey={(row) => `${row.warehouseId}-${row.productId}`}
                  loading={inventoryLoading}
                  dataSource={inventory}
                  pagination={false}
                  columns={[
                    { title: 'Warehouse', dataIndex: 'warehouseName' },
                    { title: 'Product', dataIndex: 'productName' },
                    {
                      title: 'Category',
                      dataIndex: 'category',
                      render: (value: string) => (
                        <Tag color={value === 'Pharmaceutical' ? 'geekblue' : 'cyan'}>{value}</Tag>
                      ),
                    },
                    { title: 'Total quantity', dataIndex: 'totalQuantity', align: 'right' },
                    {
                      title: 'Saleable quantity',
                      dataIndex: 'saleableQuantity',
                      align: 'right',
                      render: (value: number) => (
                        <Tag color={value > 0 ? 'green' : 'red'}>{value}</Tag>
                      ),
                    },
                  ]}
                />
              ),
            },
            {
              key: 'batches',
              label: 'Batches & expiry',
              children: (
                <Table
                  rowKey="batchId"
                  loading={batchesLoading}
                  dataSource={batches}
                  pagination={{ pageSize: 12, showSizeChanger: false }}
                  columns={[
                    { title: 'Batch', dataIndex: 'batchNumber' },
                    { title: 'Product', dataIndex: 'productName' },
                    { title: 'Warehouse', dataIndex: 'warehouseName' },
                    { title: 'Expiry date', dataIndex: 'expiryDate' },
                    {
                      title: 'Expiry status',
                      key: 'status',
                      render: (_, record) => (
                        <ExpiryTag days={record.daysToExpiry} status={record.expiryStatus} />
                      ),
                    },
                    { title: 'Available', dataIndex: 'availableQuantity', align: 'right' },
                  ]}
                />
              ),
            },
            {
              key: 'low',
              label: `Low stock (${lowStock?.length ?? 0})`,
              children: (
                <Table
                  rowKey="productId"
                  dataSource={lowStock}
                  pagination={false}
                  columns={[
                    { title: 'Product', dataIndex: 'productName' },
                    {
                      title: 'Category',
                      dataIndex: 'category',
                      render: (value: string) => (
                        <Tag color={value === 'Pharmaceutical' ? 'geekblue' : 'cyan'}>{value}</Tag>
                      ),
                    },
                    { title: 'Reorder level', dataIndex: 'reorderLevel', align: 'right' },
                    {
                      title: 'Saleable quantity',
                      dataIndex: 'saleableQuantity',
                      align: 'right',
                      render: (value: number) => <Tag color="red">{value}</Tag>,
                    },
                  ]}
                  locale={{ emptyText: 'All products are above their reorder level' }}
                />
              ),
            },
          ]}
        />
      </Card>
    </>
  );
}
