import { useQuery } from '@tanstack/react-query';
import { Card, Table, Tabs, Tag } from 'antd';
import { api } from '@/api';
import {
  ExpiryTag,
  OrderStatusTag,
  PageHeader,
  ReturnStatusTag,
  formatDate,
  formatMoney,
} from '@/components/ui';

export default function ReportsPage() {
  const { data: salesByCustomer } = useQuery({
    queryKey: ['reports', 'by-customer'],
    queryFn: () => api.salesByCustomer(),
  });
  const { data: salesByProduct } = useQuery({
    queryKey: ['reports', 'by-product'],
    queryFn: () => api.salesByProduct(),
  });
  const { data: salesByRep } = useQuery({ queryKey: ['reports', 'by-rep'], queryFn: () => api.salesByRep() });
  const { data: orders } = useQuery({ queryKey: ['orders'], queryFn: () => api.listOrders() });
  const { data: returns } = useQuery({ queryKey: ['returns'], queryFn: () => api.listReturns() });
  const { data: inventory } = useQuery({ queryKey: ['inventory'], queryFn: () => api.listInventory() });
  const { data: batches } = useQuery({ queryKey: ['batch-expiry'], queryFn: () => api.listBatchExpiry() });
  const { data: lowStock } = useQuery({ queryKey: ['low-stock'], queryFn: () => api.listLowStock() });

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Sales, fulfilment, returns and inventory summaries derived from the database views."
      />

      <Card>
        <Tabs
          items={[
            {
              key: 'by-customer',
              label: 'Sales by customer',
              children: (
                <Table
                  rowKey="customerId"
                  dataSource={salesByCustomer}
                  pagination={false}
                  columns={[
                    { title: 'Customer', dataIndex: 'customerName' },
                    { title: 'Orders', dataIndex: 'orders', align: 'right' },
                    {
                      title: 'Total sales',
                      dataIndex: 'totalSales',
                      align: 'right',
                      render: (value: number) => formatMoney(value),
                    },
                  ]}
                />
              ),
            },
            {
              key: 'by-product',
              label: 'Sales by product',
              children: (
                <Table
                  rowKey="productId"
                  dataSource={salesByProduct}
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
                    { title: 'Units sold', dataIndex: 'unitsSold', align: 'right' },
                    {
                      title: 'Total sales',
                      dataIndex: 'totalSales',
                      align: 'right',
                      render: (value: number) => formatMoney(value),
                    },
                  ]}
                />
              ),
            },
            {
              key: 'by-rep',
              label: 'Sales by representative',
              children: (
                <Table
                  rowKey="repId"
                  dataSource={salesByRep}
                  pagination={false}
                  columns={[
                    { title: 'Representative', dataIndex: 'repName' },
                    { title: 'Orders', dataIndex: 'orders', align: 'right' },
                    {
                      title: 'Total sales',
                      dataIndex: 'totalSales',
                      align: 'right',
                      render: (value: number) => formatMoney(value),
                    },
                  ]}
                />
              ),
            },
            {
              key: 'fulfilment',
              label: 'Order fulfilment',
              children: (
                <Table
                  rowKey="orderId"
                  dataSource={orders}
                  pagination={{ pageSize: 12, showSizeChanger: false }}
                  columns={[
                    { title: 'Order', dataIndex: 'orderId', render: (v: number) => `#${v}` },
                    { title: 'Customer', dataIndex: 'customerName' },
                    { title: 'Date', dataIndex: 'orderDate', render: formatDate },
                    { title: 'Status', dataIndex: 'orderStatus', render: (v) => <OrderStatusTag status={v} /> },
                    { title: 'Ordered', dataIndex: 'qtyOrdered', align: 'right' },
                    { title: 'Dispatched', dataIndex: 'qtyDispatched', align: 'right' },
                    {
                      title: 'Outstanding',
                      dataIndex: 'qtyOutstanding',
                      align: 'right',
                      render: (value: number) => (
                        <Tag color={value > 0 ? 'orange' : 'green'}>{value}</Tag>
                      ),
                    },
                  ]}
                />
              ),
            },
            {
              key: 'returns',
              label: 'Returns summary',
              children: (
                <Table
                  rowKey="returnId"
                  dataSource={returns}
                  pagination={false}
                  columns={[
                    { title: 'Return', dataIndex: 'returnId', render: (v: number) => `#${v}` },
                    { title: 'Order', dataIndex: 'orderId', render: (v: number) => `#${v}` },
                    { title: 'Customer', dataIndex: 'customerName' },
                    { title: 'Date', dataIndex: 'returnDate', render: formatDate },
                    { title: 'Status', dataIndex: 'returnStatus', render: (v) => <ReturnStatusTag status={v} /> },
                    { title: 'Lines', dataIndex: 'itemLines', align: 'right' },
                    { title: 'Qty returned', dataIndex: 'qtyReturned', align: 'right' },
                    { title: 'Qty restocked', dataIndex: 'qtyRestocked', align: 'right' },
                  ]}
                />
              ),
            },
            {
              key: 'inventory',
              label: 'Inventory by warehouse',
              children: (
                <Table
                  rowKey={(row) => `${row.warehouseId}-${row.productId}`}
                  dataSource={inventory}
                  pagination={false}
                  columns={[
                    { title: 'Warehouse', dataIndex: 'warehouseName' },
                    { title: 'Product', dataIndex: 'productName' },
                    { title: 'Total quantity', dataIndex: 'totalQuantity', align: 'right' },
                    { title: 'Saleable quantity', dataIndex: 'saleableQuantity', align: 'right' },
                  ]}
                />
              ),
            },
            {
              key: 'batches',
              label: 'Batch & expiry',
              children: (
                <Table
                  rowKey="batchId"
                  dataSource={batches}
                  pagination={{ pageSize: 12, showSizeChanger: false }}
                  columns={[
                    { title: 'Batch', dataIndex: 'batchNumber' },
                    { title: 'Product', dataIndex: 'productName' },
                    { title: 'Warehouse', dataIndex: 'warehouseName' },
                    { title: 'Expiry', dataIndex: 'expiryDate' },
                    {
                      title: 'Status',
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
              key: 'low-stock',
              label: `Low stock (${lowStock?.length ?? 0})`,
              children: (
                <Table
                  rowKey="productId"
                  dataSource={lowStock}
                  pagination={false}
                  columns={[
                    { title: 'Product', dataIndex: 'productName' },
                    { title: 'Reorder level', dataIndex: 'reorderLevel', align: 'right' },
                    { title: 'Saleable quantity', dataIndex: 'saleableQuantity', align: 'right' },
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
