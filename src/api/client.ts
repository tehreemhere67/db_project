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

/** Error carrying the message raised by the database / API so the UI can show it verbatim. */
export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ReturnableRow {
  dispatchItemId: number;
  dispatchId: number;
  orderItemId: number;
  productId: number;
  productName: string;
  batchNumber: string;
  quantityDispatched: number;
  qtyReturned: number;
  returnable: number;
}

export interface DashboardStats {
  customers: number;
  activeCustomers: number;
  products: number;
  warehouses: number;
  lowStock: number;
  pendingOrders: number;
  confirmedOrders: number;
  partialOrders: number;
  pendingReturns: number;
  nearExpiryBatches: number;
  salesTotal: number;
}

export interface ApiClient {
  // customers
  listCustomers(): Promise<Customer[]>;
  createCustomer(input: NewCustomerInput): Promise<Customer>;
  updateCustomer(customerId: number, input: NewCustomerInput): Promise<Customer>;
  setCustomerStatus(customerId: number, status: CustomerStatus): Promise<Customer>;

  // sales representatives and assignments
  listReps(): Promise<SalesRep[]>;
  createRep(input: NewRepInput): Promise<SalesRep>;
  updateRep(repId: number, input: NewRepInput): Promise<SalesRep>;
  listAssignments(customerId?: number): Promise<CustomerAssignment[]>;
  assignCustomer(customerId: number, repId: number, startDate?: string): Promise<CustomerAssignment>;

  // catalogue, warehouses, stock
  listProducts(): Promise<Product[]>;
  createProduct(input: NewProductInput): Promise<Product>;
  updateProduct(productId: number, input: NewProductInput): Promise<Product>;
  listWarehouses(): Promise<Warehouse[]>;
  createWarehouse(input: NewWarehouseInput): Promise<Warehouse>;
  listBatches(params?: { productId?: number; warehouseId?: number }): Promise<InventoryBatch[]>;
  listBatchExpiry(): Promise<BatchExpiryRow[]>;
  listInventory(): Promise<InventoryRow[]>;
  listLowStock(): Promise<LowStockRow[]>;
  availableStock(productId: number, warehouseId: number): Promise<number>;

  // orders
  listOrders(params?: { status?: OrderStatus; customerId?: number; repId?: number }): Promise<OrderSummary[]>;
  getOrder(orderId: number): Promise<{ summary: OrderSummary; items: OrderItemDetail[] }>;
  createOrder(input: NewOrderInput): Promise<SalesOrder>;
  confirmOrder(orderId: number): Promise<void>;
  rejectOrder(orderId: number, reason: string): Promise<void>;
  cancelOrder(orderId: number): Promise<void>;

  // dispatches
  listDispatches(orderId?: number): Promise<DispatchDetail[]>;
  getDispatch(dispatchId: number): Promise<DispatchDetail>;
  createDispatch(orderId: number, deliveryPerson: string, items: DispatchLineInput[]): Promise<Dispatch>;
  updateDeliveryStatus(dispatchId: number, status: DeliveryStatus): Promise<void>;

  // returns
  listReturns(params?: { status?: ReturnStatus }): Promise<ReturnSummary[]>;
  getReturn(returnId: number): Promise<{ summary: ReturnSummary; items: ReturnItemDetail[] }>;
  listReturnableForOrder(orderId: number): Promise<ReturnableRow[]>;
  createReturn(orderId: number, items: ReturnLineInput[]): Promise<SalesReturn>;
  setReturnCondition(returnItemId: number, condition: ProductCondition): Promise<void>;
  reviewReturn(returnId: number, decision: 'Approved' | 'Rejected'): Promise<void>;

  // reports
  listSalesLines(): Promise<SalesLine[]>;
  salesByCustomer(): Promise<SalesByCustomer[]>;
  salesByProduct(): Promise<SalesByProduct[]>;
  salesByRep(): Promise<SalesByRep[]>;
  dashboard(): Promise<DashboardStats>;
}
