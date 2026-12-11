import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Table,
  Typography,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { api } from '@/api';
import type { ReturnLineInput } from '@/types';
import { PageHeader, ReturnStatusTag, formatDate } from '@/components/ui';

interface DraftLine {
  dispatchItemId: number;
  productName: string;
  batchNumber: string;
  returnable: number;
  quantity: number;
  reason: string;
}

export default function ReturnsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [orderId, setOrderId] = useState<number | undefined>(undefined);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [form] = Form.useForm<{ orderId: number }>();

  const { data: returns, isLoading } = useQuery({ queryKey: ['returns'], queryFn: () => api.listReturns() });
  const { data: orders } = useQuery({ queryKey: ['orders'], queryFn: () => api.listOrders() });
  const { data: dispatches } = useQuery({ queryKey: ['dispatches', 'all'], queryFn: () => api.listDispatches() });

  const ordersWithDispatch = useMemo(() => {
    const ids = new Set((dispatches ?? []).map((d) => d.orderId));
    return (orders ?? []).filter((order) => ids.has(order.orderId));
  }, [orders, dispatches]);

  const { data: returnable } = useQuery({
    queryKey: ['returnable', orderId],
    queryFn: () => api.listReturnableForOrder(orderId!),
    enabled: !!orderId,
  });

  const startReturn = () => {
    setOrderId(undefined);
    setLines([]);
    form.resetFields();
    setOpen(true);
  };

  const loadOrder = (id: number) => {
    setOrderId(id);
    setLines([]);
  };

  // seed draft lines once the returnable rows arrive
  const returnableKey = (returnable ?? []).map((row) => row.dispatchItemId).join(',');
  useEffect(() => {
    if (!returnable) return;
    setLines(
      returnable
        .filter((row) => row.returnable > 0)
        .map((row) => ({
          dispatchItemId: row.dispatchItemId,
          productName: row.productName,
          batchNumber: row.batchNumber,
          returnable: row.returnable,
          quantity: 0,
          reason: '',
        })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returnableKey]);

  const createMutation = useMutation({
    mutationFn: (items: ReturnLineInput[]) => api.createReturn(orderId!, items),
    onSuccess: (row) => {
      message.success(`Return #${row.returnId} recorded with status Pending`);
      queryClient.invalidateQueries({ queryKey: ['returns'] });
      setOpen(false);
    },
    onError: (error: Error) => message.error(error.message),
  });

  const submit = () => {
    const items = lines
      .filter((line) => line.quantity > 0)
      .map((line) => ({ dispatchItemId: line.dispatchItemId, quantity: line.quantity, reason: line.reason }));
    if (!items.length) {
      message.warning('Enter a return quantity for at least one item');
      return;
    }
    if (items.some((item) => !item.reason.trim())) {
      message.warning('Every returned item needs a reason');
      return;
    }
    createMutation.mutate(items);
  };

  return (
    <>
      <PageHeader
        title="Sales Returns"
        subtitle="Customer returns linked to the original order and dispatch. Approval decides whether goods go back into saleable stock."
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={startReturn}>
            New return
          </Button>
        }
      />

      <Table
        rowKey="returnId"
        loading={isLoading}
        dataSource={returns}
        columns={[
          { title: 'Return', dataIndex: 'returnId', render: (v: number) => `#${v}` },
          { title: 'Order', dataIndex: 'orderId', render: (v: number) => `#${v}` },
          { title: 'Customer', dataIndex: 'customerName' },
          { title: 'Date', dataIndex: 'returnDate', render: formatDate },
          { title: 'Status', dataIndex: 'returnStatus', render: (v) => <ReturnStatusTag status={v} /> },
          { title: 'Lines', dataIndex: 'itemLines', align: 'right' },
          { title: 'Qty returned', dataIndex: 'qtyReturned', align: 'right' },
          { title: 'Qty restocked', dataIndex: 'qtyRestocked', align: 'right' },
          {
            title: '',
            key: 'view',
            render: (_, record) => (
              <Button size="small" onClick={() => navigate(`/returns/${record.returnId}`)}>
                Open
              </Button>
            ),
          },
        ]}
        pagination={{ pageSize: 10, showSizeChanger: false }}
        locale={{ emptyText: 'No returns recorded' }}
      />

      <Modal
        title="Record a customer return"
        open={open}
        width={860}
        onCancel={() => setOpen(false)}
        onOk={submit}
        okText="Record return"
        confirmLoading={createMutation.isPending}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item label="Original order" required>
            <Select
              placeholder="Select a dispatched order"
              value={orderId}
              onChange={loadOrder}
              showSearch
              optionFilterProp="label"
              options={ordersWithDispatch.map((order) => ({
                value: order.orderId,
                label: `#${order.orderId} — ${order.customerName} (${order.orderStatus})`,
              }))}
            />
          </Form.Item>
        </Form>

        {orderId ? (
          <Table
            rowKey="dispatchItemId"
            size="small"
            pagination={false}
            dataSource={lines}
            columns={[
              { title: 'Product', dataIndex: 'productName' },
              { title: 'Batch', dataIndex: 'batchNumber' },
              { title: 'Returnable', dataIndex: 'returnable', align: 'right' },
              {
                title: 'Return quantity',
                key: 'quantity',
                width: 150,
                render: (_, line) => (
                  <InputNumber
                    min={0}
                    max={line.returnable}
                    value={line.quantity}
                    onChange={(value) =>
                      setLines((current) =>
                        current.map((item) =>
                          item.dispatchItemId === line.dispatchItemId
                            ? { ...item, quantity: Number(value ?? 0) }
                            : item,
                        ),
                      )
                    }
                  />
                ),
              },
              {
                title: 'Reason',
                key: 'reason',
                render: (_, line) => (
                  <Input
                    placeholder="Damaged, near expiry, refused..."
                    value={line.reason}
                    onChange={(event) =>
                      setLines((current) =>
                        current.map((item) =>
                          item.dispatchItemId === line.dispatchItemId
                            ? { ...item, reason: event.target.value }
                            : item,
                        ),
                      )
                    }
                  />
                ),
              },
            ]}
            locale={{ emptyText: 'Nothing on this order can be returned' }}
          />
        ) : (
          <Typography.Text type="secondary">
            Select the order the customer is returning goods from.
          </Typography.Text>
        )}
      </Modal>
    </>
  );
}
