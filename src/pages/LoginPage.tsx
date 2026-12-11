import { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Radio, Select, Space, Typography } from 'antd';
import { LoginOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { ROLE_LABELS } from '@/constants';
import { useSession } from '@/session';
import type { UserRole } from '@/types';

const DEFAULT_NAMES: Record<UserRole, string> = {
  Admin: 'System Administrator',
  SalesRep: 'Sales Representative',
  Ops: 'Warehouse Supervisor',
  Returns: 'Returns Officer',
};

export default function LoginPage() {
  const { user, login } = useSession();
  const navigate = useNavigate();
  const [role, setRole] = useState<UserRole>('Admin');
  const [repId, setRepId] = useState<number | undefined>(undefined);

  const { data: reps } = useQuery({ queryKey: ['reps'], queryFn: () => api.listReps() });

  useEffect(() => {
    if (user) navigate('/dashboard', { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    if (role === 'SalesRep' && reps?.length && repId === undefined) {
      setRepId(reps[0].repId);
    }
  }, [role, reps, repId]);

  const submit = () => {
    if (role === 'SalesRep') {
      const rep = reps?.find((r) => r.repId === repId);
      if (!rep) return;
      login(role, rep.repName, rep.repId);
    } else {
      login(role, DEFAULT_NAMES[role]);
    }
    navigate('/dashboard', { replace: true });
  };

  return (
    <div className="login-shell">
      <Card className="login-card" bordered={false}>
        <Space direction="vertical" size={2} style={{ marginBottom: 20 }}>
          <Typography.Title level={3} className="login-title">
            Sales &amp; Distribution
          </Typography.Title>
          <Typography.Title level={5} style={{ margin: 0, fontWeight: 500 }}>
            Order Management System
          </Typography.Title>
          <Typography.Text type="secondary">
            CS 341 Database Systems — demonstration application
          </Typography.Text>
        </Space>

        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 18 }}
          message="Choose the role you would like to demonstrate."
          description="Sign-in is a role selector because the database models customers, representatives, products and transactions — application access is enforced at this layer."
        />

        <Form layout="vertical" onFinish={submit}>
          <Form.Item label="Role">
            <Radio.Group
              value={role}
              onChange={(event) => setRole(event.target.value as UserRole)}
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
            >
              {(Object.keys(ROLE_LABELS) as UserRole[]).map((value) => (
                <Radio.Button key={value} value={value} style={{ textAlign: 'center' }}>
                  {ROLE_LABELS[value]}
                </Radio.Button>
              ))}
            </Radio.Group>
          </Form.Item>

          {role === 'SalesRep' ? (
            <Form.Item label="Sign in as representative">
              <Select
                value={repId}
                onChange={setRepId}
                options={(reps ?? []).map((rep) => ({
                  value: rep.repId,
                  label: `${rep.repName} — ${rep.email}`,
                }))}
                placeholder="Select a sales representative"
              />
            </Form.Item>
          ) : null}

          <Button type="primary" htmlType="submit" icon={<LoginOutlined />} block size="large">
            Sign in
          </Button>
        </Form>
      </Card>
    </div>
  );
}
