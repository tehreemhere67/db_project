import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Descriptions, Select, Space, Table, Tag } from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '@/api';
import { PRODUCT_CONDITIONS } from '@/constants';
import type { ProductCondition } from '@/types';
import {
  PageHeader,
  RestockStatusTag,
  ReturnStatusTag,
  formatDate,
} from '@/components/ui';

export default function ReturnDetailPage() {
  const { returnId } = useParams();
  const id = Number(returnId);
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { data } = useQuery({
    queryKey: ['return', id],
    queryFn: () => api.getReturn(id),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['return', id] });
    queryClient.invalidateQueries({ queryKey: ['returns'] });
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
    queryClient.invalidateQueries({ queryKey: ['batches'] });
  };

  const conditionMutation = useMutation({
    mutationFn: ({ returnItemId, condition }: { returnItemId: number; condition: ProductCondition }) =>
      api.setReturnCondition(returnItemId, condition),
    onSuccess: () => {
      message.success('Condition recorded');
      invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const reviewMutation = useMutation({
    mutationFn: (decision: 'Approved' | 'Rejected') => api.reviewReturn(id, decision),
    onSuccess: (_, decision) => {
      message.success(`Return ${decision.toLowerCase()}`);
      invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const pending = data?.summary.returnStatus === 'Pending';
  const missingCondition = (data?.items ?? []).some((item) => item.productCondition === null);

  return (
    <>
      <PageHeader
        title={data ? `Return #${data.summary.returnId}` : 'Return'}
        subtitle="Inspect the returned items, record their condition, then approve or reject."
        extra={<Button onClick={() => navigate('/returns')}>Back to returns</Button>}
      />

      {data ? (
        <div className="section-stack">
          <Card>
            <Descriptions column={3} size="small">
              <Descriptions.Item label="Order">
                #{data.summary.orderId}
              </Descriptions.Item>
              <Descriptions.Item label="Customer">{data.summary.customerName}</Descriptions.Item>
              <Descriptions.Item label="Status">
                <ReturnStatusTag status={data.summary.returnStatus} />
              </Descriptions.Item>
              <Descriptions.Item label="Recorded">{formatDate(data.summary.returnDate)}</Descriptions.Item>
              <Descriptions.Item label="Qty returned">{data.summary.qtyReturned}</Descriptions.Item>
              <Descriptions.Item label="Qty restocked">{data.summary.qtyRestocked}</Descriptions.Item>
            </Descriptions>
          </Card>

          {pending && missingCondition ? (
            <Alert
              type="warning"
              showIcon
              message="Every item needs a condition before the return can be approved."
            />
          ) : null}

          <Card title="Returned items">
            <Table
              rowKey="returnItemId"
              size="small"
              pagination={false}
              dataSource={data.items}
              columns={[
                { title: 'Product', dataIndex: 'productName' },
                { title: 'Batch', dataIndex: 'batchNumber' },
                { title: 'Dispatched', dataIndex: 'quantityDispatched', align: 'right' },
                { title: 'Returned', dataIndex: 'returnQuantity', align: 'right' },
                { title: 'Reason', dataIndex: 'returnReason' },
                {
                  title: 'Condition',
                  key: 'condition',
                  render: (_, item) => (
                    <Select
                      style={{ width: 150 }}
                      placeholder="Set condition"
                      value={item.productCondition ?? undefined}
                      disabled={!pending}
                      onChange={(condition) =>
                        conditionMutation.mutate({ returnItemId: item.returnItemId, condition })
                      }
                      options={PRODUCT_CONDITIONS.map((value) => ({ value, label: value }))}
                    />
                  ),
                },
                {
                  title: 'Restock',
                  key: 'restock',
                  render: (_, item) => <RestockStatusTag status={item.restockStatus} />,
                },
              ]}
            />

            {pending ? (
              <Space style={{ marginTop: 16 }}>
                <Button
                  danger
                  onClick={() =>
                    modal.confirm({
                      title: 'Reject this return?',
                      content: 'Rejected returns do not change inventory quantities.',
                      okText: 'Reject return',
                      okButtonProps: { danger: true },
                      onOk: () => reviewMutation.mutate('Rejected'),
                    })
                  }
                  loading={reviewMutation.isPending}
                >
                  Reject return
                </Button>
                <Button
                  type="primary"
                  disabled={missingCondition}
                  loading={reviewMutation.isPending}
                  onClick={() =>
                    modal.confirm({
                      title: 'Approve this return?',
                      content:
                        'Resalable items from unexpired batches will be added back to saleable stock. Damaged or expired items will be recorded but not restocked.',
                      okText: 'Approve return',
                      onOk: () => reviewMutation.mutate('Approved'),
                    })
                  }
                >
                  Approve return
                </Button>
              </Space>
            ) : (
              <Tag style={{ marginTop: 16 }}>This return has been {data.summary.returnStatus.toLowerCase()}</Tag>
            )}
          </Card>
        </div>
      ) : null}
    </>
  );
}
