import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Form, Input, Modal, Select, Space, Table, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { api } from '@/api';
import { CUSTOMER_TYPES } from '@/constants';
import type { Customer, CustomerType, NewCustomerInput } from '@/types';
import { PageHeader } from '@/components/ui';

export default function CustomersAdminPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [search, setSearch] = useState('');
  const [form] = Form.useForm<NewCustomerInput>();

  const { data: customers, isLoading } = useQuery({ queryKey: ['customers'], queryFn: () => api.listCustomers() });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['customers'] });

  const saveMutation = useMutation({
    mutationFn: (values: NewCustomerInput) =>
      editing ? api.updateCustomer(editing.customerId, values) : api.createCustomer(values),
    onSuccess: () => {
      message.success(editing ? 'Customer updated' : 'Customer created');
      setOpen(false);
      setEditing(null);
      form.resetFields();
      invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ customerId, status }: { customerId: number; status: 'Active' | 'Inactive' }) =>
      api.setCustomerStatus(customerId, status),
    onSuccess: () => {
      message.success('Customer status updated');
      invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const rows = useMemo(() => {
    const list = customers ?? [];
    const term = search.trim().toLowerCase();
    return term
      ? list.filter(
          (c) =>
            c.customerName.toLowerCase().includes(term) ||
            c.customerType.toLowerCase().includes(term) ||
            c.phone.includes(term),
        )
      : list;
  }, [customers, search]);

  const openCreate = () => {
    setEditing(null);
    form.setFieldsValue({
      customerName: '',
      customerType: 'Pharmacy',
      phone: '',
      address: '',
      status: 'Active',
    });
    setOpen(true);
  };

  const openEdit = (customer: Customer) => {
    setEditing(customer);
    form.setFieldsValue({ ...customer });
    setOpen(true);
  };

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle="Business customers that place orders. A deactivated customer keeps its history but cannot be used for new orders."
        extra={
          <Space>
            <Input.Search placeholder="Search name, type, phone" allowClear onChange={(e) => setSearch(e.target.value)} style={{ width: 240 }} />
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              New customer
            </Button>
          </Space>
        }
      />

      <Table
        rowKey="customerId"
        loading={isLoading}
        dataSource={rows}
        columns={[
          { title: 'ID', dataIndex: 'customerId', width: 70 },
          { title: 'Customer', dataIndex: 'customerName' },
          { title: 'Type', dataIndex: 'customerType', render: (value: CustomerType) => <Tag>{value}</Tag> },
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
            width: 190,
            render: (_, record) => (
              <Space>
                <Button size="small" onClick={() => openEdit(record)}>
                  Edit
                </Button>
                <Button
                  size="small"
                  danger={record.status === 'Active'}
                  onClick={() =>
                    statusMutation.mutate({
                      customerId: record.customerId,
                      status: record.status === 'Active' ? 'Inactive' : 'Active',
                    })
                  }
                >
                  {record.status === 'Active' ? 'Deactivate' : 'Activate'}
                </Button>
              </Space>
            ),
          },
        ]}
        pagination={{ pageSize: 10, showSizeChanger: false }}
      />

      <Modal
        title={editing ? `Edit customer #${editing.customerId}` : 'New customer'}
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
          <Form.Item name="customerName" label="Customer name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="customerType" label="Customer type" rules={[{ required: true }]}>
            <Select options={CUSTOMER_TYPES.map((value) => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item name="phone" label="Phone" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="address" label="Address" rules={[{ required: true }]}>
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="status" label="Status" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'Active', label: 'Active' },
                { value: 'Inactive', label: 'Inactive' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
