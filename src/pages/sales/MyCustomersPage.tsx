import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Table, Tag } from 'antd';
import { useNavigate } from 'react-router-dom';
import { api } from '@/api';
import { useCurrentUser } from '@/session';
import { PageHeader } from '@/components/ui';

export default function MyCustomersPage() {
  const user = useCurrentUser();
  const navigate = useNavigate();

  const { data: assignments } = useQuery({ queryKey: ['assignments'], queryFn: () => api.listAssignments() });
  const { data: customers, isLoading } = useQuery({ queryKey: ['customers'], queryFn: () => api.listCustomers() });

  const myCustomerIds = useMemo(
    () =>
      new Set(
        (assignments ?? [])
          .filter((a) => a.repId === user.repId && a.endDate === null)
          .map((a) => a.customerId),
      ),
    [assignments, user.repId],
  );

  const rows = (customers ?? []).filter((c) => myCustomerIds.has(c.customerId));

  return (
    <>
      <PageHeader
        title="My Customers"
        subtitle="Outlets currently assigned to you. Only these customers can be selected when booking an order."
      />
      <Table
        rowKey="customerId"
        loading={isLoading}
        dataSource={rows}
        columns={[
          { title: 'ID', dataIndex: 'customerId', width: 70 },
          { title: 'Customer', dataIndex: 'customerName' },
          { title: 'Type', dataIndex: 'customerType', render: (value: string) => <Tag>{value}</Tag> },
          { title: 'Phone', dataIndex: 'phone' },
          { title: 'Address', dataIndex: 'address', ellipsis: true },
          {
            title: 'Status',
            dataIndex: 'status',
            render: (value: string) => <Tag color={value === 'Active' ? 'green' : 'red'}>{value}</Tag>,
          },
          {
            title: 'Actions',
            key: 'actions',
            render: (_, record) => (
              <Button
                size="small"
                type="primary"
                disabled={record.status !== 'Active'}
                onClick={() => navigate(`/sales/orders/new?customerId=${record.customerId}`)}
              >
                Book order
              </Button>
            ),
          },
        ]}
        pagination={false}
      />
    </>
  );
}
