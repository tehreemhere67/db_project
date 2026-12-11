import { useMemo } from 'react';
import { Layout, Menu, Space, Tag, Typography, Button } from 'antd';
import {
  AppstoreOutlined,
  AuditOutlined,
  BankOutlined,
  BarsOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  DollarOutlined,
  InboxOutlined,
  LogoutOutlined,
  PlusSquareOutlined,
  ShoppingCartOutlined,
  ShoppingOutlined,
  TeamOutlined,
  UserSwitchOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ROLE_LABELS } from '@/constants';
import { useSession } from '@/session';
import type { UserRole } from '@/types';

const { Header, Sider, Content } = Layout;

interface NavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  roles: UserRole[];
}

const NAV: NavItem[] = [
  { key: '/dashboard', label: 'Dashboard', icon: <DashboardOutlined />, roles: ['Admin', 'SalesRep', 'Ops', 'Returns'] },

  { key: '/admin/customers', label: 'Customers', icon: <TeamOutlined />, roles: ['Admin'] },
  { key: '/admin/reps', label: 'Sales Representatives', icon: <UserSwitchOutlined />, roles: ['Admin'] },
  { key: '/admin/assignments', label: 'Customer Assignments', icon: <AuditOutlined />, roles: ['Admin'] },
  { key: '/admin/catalogue', label: 'Products & Warehouses', icon: <AppstoreOutlined />, roles: ['Admin'] },

  { key: '/sales/customers', label: 'My Customers', icon: <TeamOutlined />, roles: ['SalesRep'] },
  { key: '/sales/catalogue', label: 'Product Catalogue', icon: <ShoppingOutlined />, roles: ['SalesRep'] },
  { key: '/sales/orders/new', label: 'Book Order', icon: <PlusSquareOutlined />, roles: ['SalesRep'] },
  { key: '/sales/orders', label: 'My Orders', icon: <ShoppingCartOutlined />, roles: ['SalesRep'] },

  { key: '/ops/orders', label: 'Pending Orders', icon: <BarsOutlined />, roles: ['Ops'] },
  { key: '/ops/fulfilment', label: 'Fulfilment & Dispatch', icon: <InboxOutlined />, roles: ['Ops'] },
  { key: '/ops/dispatches', label: 'Dispatch Register', icon: <DatabaseOutlined />, roles: ['Ops'] },
  { key: '/ops/inventory', label: 'Inventory & Batches', icon: <BankOutlined />, roles: ['Ops'] },

  { key: '/returns', label: 'Returns', icon: <DollarOutlined />, roles: ['Returns'] },
  { key: '/reports', label: 'Reports', icon: <AuditOutlined />, roles: ['Admin', 'Ops', 'Returns'] },
];

export default function AppLayout() {
  const { user, logout } = useSession();
  const navigate = useNavigate();
  const location = useLocation();

  const items = useMemo(
    () =>
      NAV.filter((item) => user && item.roles.includes(user.role)).map((item) => ({
        key: item.key,
        icon: item.icon,
        label: item.label,
      })),
    [user],
  );

  const selectedKey =
    NAV.find((item) => location.pathname.startsWith(item.key))?.key ?? '/dashboard';

  return (
    <Layout className="app-shell">
      <Sider width={232} theme="dark" breakpoint="lg" collapsedWidth={0}>
        <div className="brand">
          <div className="brand-mark">S&amp;D</div>
          <div className="brand-text">
            <Typography.Text strong style={{ color: '#fff' }}>
              Order Management
            </Typography.Text>
            <Typography.Text style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11 }}>
              Sales &amp; Distribution
            </Typography.Text>
          </div>
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          items={items}
          onClick={({ key }) => navigate(key)}
          style={{ background: 'transparent' }}
        />
      </Sider>
      <Layout>
        <Header className="app-header">
          <Space size="middle">
            <Tag color="blue">{user ? ROLE_LABELS[user.role] : ''}</Tag>
            <Typography.Text strong>{user?.displayName}</Typography.Text>
          </Space>
          <Button type="text" icon={<LogoutOutlined />} onClick={logout}>
            Sign out
          </Button>
        </Header>
        <Content className="app-content">
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
