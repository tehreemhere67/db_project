import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Table, Tag } from 'antd';
import { api } from '@/api';
import { DeliveryStatusTag, PageHeader, formatDate } from '@/components/ui';

const NEXT: Record<string, string | null> = {
  Pending: 'Out for Delivery',
  'Out for Delivery': 'Delivered',
  Delivered: null,
};

export default function DispatchRegisterPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const { data: dispatches, isLoading } = useQuery({
    queryKey: ['dispatches', 'all'],
    queryFn: () => api.listDispatches(),
  });

  const deliveryMutation = useMutation({
    mutationFn: ({ dispatchId, status }: { dispatchId: number; status: 'Out for Delivery' | 'Delivered' }) =>
      api.updateDeliveryStatus(dispatchId, status),
    onSuccess: () => {
      message.success('Delivery status updated');
      queryClient.invalidateQueries({ queryKey: ['dispatches'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  return (
    <>
      <PageHeader
        title="Dispatch Register"
        subtitle="Every dispatch recorded against an order. Delivery status moves forward only: Pending → Out for Delivery → Delivered."
      />

      <Table
        rowKey="dispatchId"
        loading={isLoading}
        dataSource={dispatches}
        expandable={{
          expandedRowKeys: expandedId ? [expandedId] : [],
          onExpand: (expanded, record) => setExpandedId(expanded ? record.dispatchId : null),
          expandedRowRender: (record) => (
            <Table
              rowKey="dispatchItemId"
              size="small"
              pagination={false}
              dataSource={record.items}
              columns={[
                { title: 'Product', dataIndex: 'productName' },
                { title: 'Batch', dataIndex: 'batchNumber' },
                { title: 'Quantity dispatched', dataIndex: 'quantityDispatched', align: 'right' },
              ]}
            />
          ),
        }}
        columns={[
          { title: 'Dispatch', dataIndex: 'dispatchId', render: (v: number) => `#${v}` },
          { title: 'Order', dataIndex: 'orderId', render: (v: number) => `#${v}` },
          { title: 'Customer', dataIndex: 'customerName' },
          { title: 'Date', dataIndex: 'dispatchDate', render: formatDate },
          { title: 'Delivery person', dataIndex: 'deliveryPerson' },
          { title: 'Items', key: 'items', align: 'right', render: (_, record) => record.items.length },
          { title: 'Delivery status', dataIndex: 'deliveryStatus', render: (v) => <DeliveryStatusTag status={v} /> },
          {
            title: 'Order status',
            dataIndex: 'orderStatus',
            render: (v: string) => <Tag>{v}</Tag>,
          },
          {
            title: 'Action',
            key: 'action',
            render: (_, record) => {
              const next = NEXT[record.deliveryStatus];
              if (!next) return <span className="muted">Delivered</span>;
              return (
                <Button
                  size="small"
                  onClick={() =>
                    deliveryMutation.mutate({
                      dispatchId: record.dispatchId,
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
        pagination={{ pageSize: 10, showSizeChanger: false }}
      />
    </>
  );
}
