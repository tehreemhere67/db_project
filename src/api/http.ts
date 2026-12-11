import { ApiError } from './client';
import type { ApiClient, DashboardStats, ReturnableRow } from './client';
import type {
  BatchExpiryRow,
  Customer,
  CustomerAssignment,
  CustomerStatus,
  DeliveryStatus,
  Dispatch,
  DispatchDetail,
  DispatchLineInput,
  InventoryBatch,
  InventoryRow,
  LowStockRow,
  NewCustomerInput,
  NewOrderInput,
  NewProductInput,
  NewRepInput,
  NewWarehouseInput,
  OrderItemDetail,
  OrderStatus,
  OrderSummary,
  Product,
  ProductCondition,
  ReturnItemDetail,
  ReturnLineInput,
  ReturnStatus,
  ReturnSummary,
  SalesByCustomer,
  SalesByProduct,
  SalesByRep,
  SalesLine,
  SalesOrder,
  SalesRep,
  SalesReturn,
  Warehouse,
} from '@/types';

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    let message = text || `${response.status} ${response.statusText}`;
    try {
      const parsed = JSON.parse(text) as { message?: string; error?: string };
      message = parsed.message ?? parsed.error ?? message;
    } catch {
      // keep the raw text - the backend is expected to pass the PostgreSQL
      // exception message through so the UI can display it verbatim.
    }
    throw new ApiError(message);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

/** REST implementation of the API contract in docs/api-contract.md. */
export class HttpApi implements ApiClient {
  listCustomers = () => request<Customer[]>('GET', '/customers');
  createCustomer = (input: NewCustomerInput) => request<Customer>('POST', '/customers', input);
  updateCustomer = (customerId: number, input: NewCustomerInput) =>
    request<Customer>('PATCH', `/customers/${customerId}`, input);
  setCustomerStatus = (customerId: number, status: CustomerStatus) =>
    request<Customer>('POST', `/customers/${customerId}/status`, { status });

  listReps = () => request<SalesRep[]>('GET', '/reps');
  createRep = (input: NewRepInput) => request<SalesRep>('POST', '/reps', input);
  updateRep = (repId: number, input: NewRepInput) => request<SalesRep>('PATCH', `/reps/${repId}`, input);
  listAssignments = (customerId?: number) =>
    request<CustomerAssignment[]>('GET', customerId ? `/assignments?customerId=${customerId}` : '/assignments');
  assignCustomer = (customerId: number, repId: number, startDate?: string) =>
    request<CustomerAssignment>('POST', '/assignments', { customerId, repId, startDate });

  listProducts = () => request<Product[]>('GET', '/products');
  createProduct = (input: NewProductInput) => request<Product>('POST', '/products', input);
  updateProduct = (productId: number, input: NewProductInput) =>
    request<Product>('PATCH', `/products/${productId}`, input);
  listWarehouses = () => request<Warehouse[]>('GET', '/warehouses');
  createWarehouse = (input: NewWarehouseInput) => request<Warehouse>('POST', '/warehouses', input);
  listBatches = (params?: { productId?: number; warehouseId?: number }) => {
    const query = new URLSearchParams();
    if (params?.productId) query.set('productId', String(params.productId));
    if (params?.warehouseId) query.set('warehouseId', String(params.warehouseId));
    const qs = query.toString();
    return request<InventoryBatch[]>('GET', qs ? `/batches?${qs}` : '/batches');
  };
  listBatchExpiry = () => request<BatchExpiryRow[]>('GET', '/reports/batches');
  listInventory = () => request<InventoryRow[]>('GET', '/reports/inventory');
  listLowStock = () => request<LowStockRow[]>('GET', '/reports/low-stock');
  availableStock = (productId: number, warehouseId: number) =>
    request<number>('GET', `/stock-check?productId=${productId}&warehouseId=${warehouseId}`);

  listOrders = (params?: { status?: OrderStatus; customerId?: number; repId?: number }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.customerId) query.set('customerId', String(params.customerId));
    if (params?.repId) query.set('repId', String(params.repId));
    const qs = query.toString();
    return request<OrderSummary[]>('GET', qs ? `/orders?${qs}` : '/orders');
  };
  getOrder = (orderId: number) =>
    request<{ summary: OrderSummary; items: OrderItemDetail[] }>('GET', `/orders/${orderId}`);
  createOrder = (input: NewOrderInput) => request<SalesOrder>('POST', '/orders', input);
  confirmOrder = (orderId: number) => request<void>('POST', `/orders/${orderId}/confirm`);
  rejectOrder = (orderId: number, reason: string) =>
    request<void>('POST', `/orders/${orderId}/reject`, { reason });
  cancelOrder = (orderId: number) => request<void>('POST', `/orders/${orderId}/cancel`);

  listDispatches = (orderId?: number) =>
    request<DispatchDetail[]>('GET', orderId ? `/dispatches?orderId=${orderId}` : '/dispatches');
  getDispatch = (dispatchId: number) => request<DispatchDetail>('GET', `/dispatches/${dispatchId}`);
  createDispatch = (orderId: number, deliveryPerson: string, items: DispatchLineInput[]) =>
    request<Dispatch>('POST', '/dispatches', { orderId, deliveryPerson, items });
  updateDeliveryStatus = (dispatchId: number, status: DeliveryStatus) =>
    request<void>('PATCH', `/dispatches/${dispatchId}/status`, { status });

  listReturns = (params?: { status?: ReturnStatus }) =>
    request<ReturnSummary[]>('GET', params?.status ? `/returns?status=${params.status}` : '/returns');
  getReturn = (returnId: number) =>
    request<{ summary: ReturnSummary; items: ReturnItemDetail[] }>('GET', `/returns/${returnId}`);
  listReturnableForOrder = (orderId: number) =>
    request<ReturnableRow[]>('GET', `/returns/returnable?orderId=${orderId}`);
  createReturn = (orderId: number, items: ReturnLineInput[]) =>
    request<SalesReturn>('POST', '/returns', { orderId, items });
  setReturnCondition = (returnItemId: number, condition: ProductCondition) =>
    request<void>('PATCH', `/return-items/${returnItemId}/condition`, { condition });
  reviewReturn = (returnId: number, decision: 'Approved' | 'Rejected') =>
    request<void>('POST', `/returns/${returnId}/review`, { decision });

  listSalesLines = () => request<SalesLine[]>('GET', '/reports/sales-lines');
  salesByCustomer = () => request<SalesByCustomer[]>('GET', '/reports/sales?by=customer');
  salesByProduct = () => request<SalesByProduct[]>('GET', '/reports/sales?by=product');
  salesByRep = () => request<SalesByRep[]>('GET', '/reports/sales?by=rep');
  dashboard = () => request<DashboardStats>('GET', '/dashboard');
}
