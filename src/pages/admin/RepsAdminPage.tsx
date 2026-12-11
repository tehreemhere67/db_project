import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Form, Input, Modal, Space, Table } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { api } from '@/api';
import type { NewRepInput, SalesRep } from '@/types';
import { PageHeader, formatDate } from '@/components/ui';

export default function RepsAdminPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SalesRep | null>(null);
  const [form] = Form.useForm<NewRepInput>();

  const { data: reps, isLoading } = useQuery({ queryKey: ['reps'], queryFn: () => api.listReps() });
  const { data: assignments } = useQuery({ queryKey: ['assignments'], queryFn: () => api.listAssignments() });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['reps'] });
    queryClient.invalidateQueries({ queryKey: ['assignments'] });
  };

  const saveMutation = useMutation({
    mutationFn: (values: NewRepInput) => (editing ? api.updateRep(editing.repId, values) : api.createRep(values)),
    onSuccess: () => {
      message.success(editing ? 'Representative updated' : 'Representative created');
      setOpen(false);
      setEditing(null);
      form.resetFields();
      invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  return (
    <>
      <PageHeader
        title="Sales Representatives"
        subtitle="Field staff who book orders. Representatives are also the identity used by the Sales Representative role."
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              setEditing(null);
              form.setFieldsValue({ repName: '', phone: '', email: '' });
              setOpen(true);
            }}
          >
            New representative
          </Button>
        }
      />

      <Table
        rowKey="repId"
        loading={isLoading}
        dataSource={reps}
        columns={[
          { title: 'ID', dataIndex: 'repId', width: 70 },
          { title: 'Name', dataIndex: 'repName' },
          { title: 'Phone', dataIndex: 'phone' },
          { title: 'Email', dataIndex: 'email' },
          {
            title: 'Active assignments',
            key: 'active',
            align: 'right',
            render: (_, record) =>
              (assignments ?? []).filter((a) => a.repId === record.repId && a.endDate === null).length,
          },
          {
            title: 'Actions',
            key: 'actions',
            width: 120,
            render: (_, record) => (
              <Button
                size="small"
                onClick={() => {
                  setEditing(record);
                  form.setFieldsValue({ ...record });
                  setOpen(true);
                }}
              >
                Edit
              </Button>
            ),
          },
        ]}
        pagination={false}
      />

      <Modal
        title={editing ? `Edit representative #${editing.repId}` : 'New representative'}
        open={open}
        onCancel={() => {
          setOpen(false);
          setEditing(null);
        }}
        onOk={() => form.submit()}
        confirmLoading={saveMutation.isPending}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={(values) => saveMutation.mutate(values)}>
          <Form.Item name="repName" label="Full name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="phone" label="Phone" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="email"
            label="Email"
            rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}
          >
            <Input />
          </Form.Item>
        </Form>
        <Table
          size="small"
          rowKey="assignmentId"
          pagination={false}
          showHeader={false}
          dataSource={(assignments ?? []).filter((a) => editing && a.repId === editing.repId)}
          columns={[
            {
              render: (_, assignment) => (
                <Space>
                  <span>Assignment #{assignment.assignmentId}</span>
                  <span className="muted">
                    {formatDate(assignment.startDate)} — {assignment.endDate ? formatDate(assignment.endDate) : 'open'}
                  </span>
                </Space>
              ),
            },
          ]}
        />
      </Modal>
    </>
  );
}
