import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, DatePicker, Form, Modal, Select, Space, Table, Tag } from 'antd';
import { UserAddOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '@/api';
import { PageHeader, formatDate } from '@/components/ui';

export default function AssignmentsAdminPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<{ customerId: number; repId: number; startDate: dayjs.Dayjs }>();

  const { data: assignments, isLoading } = useQuery({ queryKey: ['assignments'], queryFn: () => api.listAssignments() });
  const { data: customers } = useQuery({ queryKey: ['customers'], queryFn: () => api.listCustomers() });
  const { data: reps } = useQuery({ queryKey: ['reps'], queryFn: () => api.listReps() });

  const nameOf = (id: number) => (customers ?? []).find((c) => c.customerId === id)?.customerName ?? `Customer ${id}`;
  const repOf = (id: number) => (reps ?? []).find((r) => r.repId === id)?.repName ?? `Rep ${id}`;

  const assignMutation = useMutation({
    mutationFn: (values: { customerId: number; repId: number; startDate: dayjs.Dayjs }) =>
      api.assignCustomer(values.customerId, values.repId, values.startDate.format('YYYY-MM-DD')),
    onSuccess: () => {
      message.success('Customer assigned - the previous open assignment was closed automatically');
      setOpen(false);
      form.resetFields();
      queryClient.invalidateQueries({ queryKey: ['assignments'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  return (
    <>
      <PageHeader
        title="Customer Assignments"
        subtitle="Historical record of which representative serves which customer. Assigning a new representative closes the previous open assignment."
        extra={
          <Button type="primary" icon={<UserAddOutlined />} onClick={() => setOpen(true)}>
            Assign customer
          </Button>
        }
      />

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="A customer can have only one open assignment at a time; the database closes the previous one automatically."
      />

      <Table
        rowKey="assignmentId"
        loading={isLoading}
        dataSource={assignments}
        columns={[
          { title: 'ID', dataIndex: 'assignmentId', width: 70 },
          { title: 'Customer', dataIndex: 'customerId', render: (v: number) => nameOf(v) },
          { title: 'Representative', dataIndex: 'repId', render: (v: number) => repOf(v) },
          { title: 'Start', dataIndex: 'startDate', render: formatDate },
          { title: 'End', dataIndex: 'endDate', render: (v: string | null) => (v ? formatDate(v) : '—') },
          {
            title: 'State',
            key: 'state',
            render: (_, record) =>
              record.endDate ? <Tag>Closed</Tag> : <Tag color="green">Open</Tag>,
          },
        ]}
        pagination={{ pageSize: 12, showSizeChanger: false }}
      />

      <Modal
        title="Assign customer to representative"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={assignMutation.isPending}
        destroyOnClose
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ startDate: dayjs() }}
          onFinish={(values) => assignMutation.mutate(values)}
        >
          <Form.Item name="customerId" label="Customer" rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={(customers ?? []).map((c) => ({
                value: c.customerId,
                label: `${c.customerName} (${c.customerType})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="repId" label="Representative" rules={[{ required: true }]}>
            <Select options={(reps ?? []).map((r) => ({ value: r.repId, label: r.repName }))} />
          </Form.Item>
          <Form.Item name="startDate" label="Start date" rules={[{ required: true }]}>
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Space />
        </Form>
      </Modal>
    </>
  );
}
