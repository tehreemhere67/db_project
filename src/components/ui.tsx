import dayjs from 'dayjs';
import { Card, Empty, Statistic, Tag, Typography } from 'antd';
import type { ReactNode } from 'react';
import type {
  DeliveryStatus,
  OrderStatus,
  RestockStatus,
  ReturnStatus,
} from '@/types';
import {
  DELIVERY_STATUS_COLOR,
  ORDER_STATUS_COLOR,
  RESTOCK_STATUS_COLOR,
  RETURN_STATUS_COLOR,
} from '@/constants';

export const formatMoney = (value: number) =>
  `Rs ${value.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const formatDate = (value: string | null | undefined) =>
  value ? dayjs(value).format('DD MMM YYYY') : '—';

export function PageHeader({
  title,
  subtitle,
  extra,
}: {
  title: string;
  subtitle?: string;
  extra?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        <Typography.Title level={3} style={{ marginBottom: subtitle ? 4 : 0 }}>
          {title}
        </Typography.Title>
        {subtitle ? <Typography.Text type="secondary">{subtitle}</Typography.Text> : null}
      </div>
      {extra ? <div className="page-header-extra">{extra}</div> : null}
    </div>
  );
}

export function OrderStatusTag({ status }: { status: OrderStatus }) {
  return <Tag color={ORDER_STATUS_COLOR[status]}>{status}</Tag>;
}

export function DeliveryStatusTag({ status }: { status: DeliveryStatus }) {
  return <Tag color={DELIVERY_STATUS_COLOR[status]}>{status}</Tag>;
}

export function ReturnStatusTag({ status }: { status: ReturnStatus }) {
  return <Tag color={RETURN_STATUS_COLOR[status]}>{status}</Tag>;
}

export function RestockStatusTag({ status }: { status: RestockStatus }) {
  return <Tag color={RESTOCK_STATUS_COLOR[status]}>{status}</Tag>;
}

export function ExpiryTag({ days, status }: { days: number; status: string }) {
  const color = status === 'Expired' ? 'red' : status === 'Near Expiry' ? 'orange' : 'green';
  return (
    <Tag color={color}>
      {status === 'Expired' ? `Expired (${Math.abs(days)}d ago)` : `${days}d`}
    </Tag>
  );
}

export function StatCard({
  title,
  value,
  suffix,
  hint,
  onClick,
}: {
  title: string;
  value: number | string;
  suffix?: string;
  hint?: string;
  onClick?: () => void;
}) {
  return (
    <Card size="small" className="stat-card" hoverable={!!onClick} onClick={onClick}>
      <Statistic title={title} value={value} suffix={suffix} />
      {hint ? (
        <Typography.Text type="secondary" className="stat-hint">
          {hint}
        </Typography.Text>
      ) : null}
    </Card>
  );
}

export function EmptyBlock({ description = 'No records yet' }: { description?: string }) {
  return (
    <Card>
      <Empty description={description} />
    </Card>
  );
}

export const moneyColumn = (title: string, dataIndex: string) => ({
  title,
  dataIndex,
  align: 'right' as const,
  render: (value: number) => formatMoney(value),
});
