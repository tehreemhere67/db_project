import type {
  CustomerStatus,
  CustomerType,
  DeliveryStatus,
  OrderStatus,
  ProductCategory,
  ProductCondition,
  RestockStatus,
  ReturnStatus,
  UserRole,
} from './types';

// Values below are copied verbatim from the CHECK constraints in
// 02_constraints_triggers_procedures.sql - the database is case sensitive.
export const CUSTOMER_TYPES: CustomerType[] = [
  'Pharmacy',
  'Retailer',
  'Wholesaler',
  'Institutional',
  'Modern Trade',
  'E-commerce',
];

export const PRODUCT_CATEGORIES: ProductCategory[] = ['Pharmaceutical', 'FMCG'];

export const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Rejected',
  'Partially Fulfilled',
  'Completed',
  'Cancelled',
];

export const DELIVERY_STATUSES: DeliveryStatus[] = ['Pending', 'Out for Delivery', 'Delivered'];

export const RETURN_STATUSES: ReturnStatus[] = ['Pending', 'Approved', 'Rejected'];

export const PRODUCT_CONDITIONS: ProductCondition[] = ['Resalable', 'Damaged', 'Expired'];

export const RESTOCK_STATUSES: RestockStatus[] = ['Pending', 'Restocked', 'Not Restocked'];

export const CUSTOMER_STATUSES: CustomerStatus[] = ['Active', 'Inactive'];

export const ORDER_STATUS_COLOR: Record<OrderStatus, string> = {
  Pending: 'gold',
  Confirmed: 'blue',
  Rejected: 'red',
  'Partially Fulfilled': 'orange',
  Completed: 'green',
  Cancelled: 'default',
};

export const DELIVERY_STATUS_COLOR: Record<DeliveryStatus, string> = {
  Pending: 'gold',
  'Out for Delivery': 'blue',
  Delivered: 'green',
};

export const RETURN_STATUS_COLOR: Record<ReturnStatus, string> = {
  Pending: 'gold',
  Approved: 'green',
  Rejected: 'red',
};

export const RESTOCK_STATUS_COLOR: Record<RestockStatus, string> = {
  Pending: 'default',
  Restocked: 'green',
  'Not Restocked': 'volcano',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  Admin: 'Administrator',
  SalesRep: 'Sales Representative',
  Ops: 'Order Processing & Warehouse',
  Returns: 'Returns Processing',
};

export const ROLE_HOME: Record<UserRole, string> = {
  Admin: '/dashboard',
  SalesRep: '/dashboard',
  Ops: '/dashboard',
  Returns: '/dashboard',
};

export const LOW_STOCK_WINDOW_DAYS = 90;
