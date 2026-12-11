import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Form, Input, InputNumber, Modal, Select, Space, Table, Tabs, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { api } from '@/api';
import { PRODUCT_CATEGORIES } from '@/constants';
import type { NewProductInput, NewWarehouseInput, Product } from '@/types';
import { PageHeader, formatMoney } from '@/components/ui';

export default function CatalogueAdminPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [productOpen, setProductOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [warehouseOpen, setWarehouseOpen] = useState(false);
  const [productForm] = Form.useForm<NewProductInput>();
  const [warehouseForm] = Form.useForm<NewWarehouseInput>();

  const { data: products, isLoading: productsLoading } = useQuery({ queryKey: ['products'], queryFn: () => api.listProducts() });
  const { data: warehouses, isLoading: warehousesLoading } = useQuery({ queryKey: ['warehouses'], queryFn: () => api.listWarehouses() });

  const saveProduct = useMutation({
    mutationFn: (values: NewProductInput) =>
      editing ? api.updateProduct(editing.productId, values) : api.createProduct(values),
    onSuccess: () => {
      message.success(editing ? 'Product updated' : 'Product created');
      setProductOpen(false);
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const saveWarehouse = useMutation({
    mutationFn: (values: NewWarehouseInput) => api.createWarehouse(values),
    onSuccess: () => {
      message.success('Warehouse created');
      setWarehouseOpen(false);
      warehouseForm.resetFields();
      queryClient.invalidateQueries({ queryKey: ['warehouses'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  return (
    <>
      <PageHeader
        title="Products & Warehouses"
        subtitle="Central product catalogue and the warehouses that hold stock."
      />

      <Card>
        <Tabs
          items={[
            {
              key: 'products',
              label: 'Products',
              children: (
                <>
                  <div className="row-between" style={{ marginBottom: 12 }}>
                    <span className="muted">Unit price is snapshot onto each order line at booking time.</span>
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => {
                        setEditing(null);
                        productForm.setFieldsValue({
                          productName: '',
                          category: 'Pharmaceutical',
                          unitPrice: 100,
                          reorderLevel: 100,
                        });
                        setProductOpen(true);
                      }}
                    >
                      New product
                    </Button>
                  </div>
                  <Table
                    rowKey="productId"
                    loading={productsLoading}
                    dataSource={products}
                    pagination={false}
                    columns={[
                      { title: 'ID', dataIndex: 'productId', width: 70 },
                      { title: 'Product', dataIndex: 'productName' },
                      {
                        title: 'Category',
                        dataIndex: 'category',
                        render: (value: string) => (
                          <Tag color={value === 'Pharmaceutical' ? 'geekblue' : 'cyan'}>{value}</Tag>
                        ),
                      },
                      { title: 'Unit price', dataIndex: 'unitPrice', align: 'right', render: (v: number) => formatMoney(v) },
                      { title: 'Reorder level', dataIndex: 'reorderLevel', align: 'right' },
                      {
                        title: 'Actions',
                        key: 'actions',
                        render: (_, record) => (
                          <Button
                            size="small"
                            onClick={() => {
                              setEditing(record);
                              productForm.setFieldsValue({ ...record });
                              setProductOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                        ),
                      },
                    ]}
                  />
                </>
              ),
            },
            {
              key: 'warehouses',
              label: 'Warehouses',
              children: (
                <>
                  <div className="row-between" style={{ marginBottom: 12 }}>
                    <span className="muted">Each batch is stored in exactly one warehouse.</span>
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => {
                        warehouseForm.setFieldsValue({ warehouseName: '', location: '' });
                        setWarehouseOpen(true);
                      }}
                    >
                      New warehouse
                    </Button>
                  </div>
                  <Table
                    rowKey="warehouseId"
                    loading={warehousesLoading}
                    dataSource={warehouses}
                    pagination={false}
                    columns={[
                      { title: 'ID', dataIndex: 'warehouseId', width: 70 },
                      { title: 'Warehouse', dataIndex: 'warehouseName' },
                      { title: 'Location', dataIndex: 'location' },
                    ]}
                  />
                </>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title={editing ? `Edit product #${editing.productId}` : 'New product'}
        open={productOpen}
        onCancel={() => {
          setProductOpen(false);
          setEditing(null);
        }}
        onOk={() => productForm.submit()}
        confirmLoading={saveProduct.isPending}
        destroyOnClose
      >
        <Form form={productForm} layout="vertical" onFinish={(values) => saveProduct.mutate(values)}>
          <Form.Item name="productName" label="Product name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="category" label="Category" rules={[{ required: true }]}>
            <Select options={PRODUCT_CATEGORIES.map((value) => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item
            name="unitPrice"
            label="Unit price (Rs)"
            rules={[{ required: true, message: 'Price is required' }]}
          >
            <InputNumber min={1} step={10} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="reorderLevel" label="Reorder level" rules={[{ required: true }]}>
            <InputNumber min={0} step={10} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="New warehouse"
        open={warehouseOpen}
        onCancel={() => setWarehouseOpen(false)}
        onOk={() => warehouseForm.submit()}
        confirmLoading={saveWarehouse.isPending}
        destroyOnClose
      >
        <Form form={warehouseForm} layout="vertical" onFinish={(values) => saveWarehouse.mutate(values)}>
          <Form.Item name="warehouseName" label="Warehouse name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="location" label="Location" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Space />
        </Form>
      </Modal>
    </>
  );
}
