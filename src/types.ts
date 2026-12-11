// Domain types mapped 1:1 to the PostgreSQL schema (01_schema_dbdesigner.sql)
// and the derived views/procedures (02_constraints_triggers_procedures.sql).

export type CustomerType =
  | 'Pharmacy'
  | 'Retailer'
  | 'Wholesaler'
  | 'Institutional'
  | 'Modern Trade'
  | 'E-commerce';

export type CustomerStatus = 'Active' | 'Inactive';
export type ProductCategory = 'Pharmaceutical' | 'FMCG';
export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Rejected'
  | 'Partially Fulfilled'
  | 'Completed'
  | 'Cancelled';
export type DeliveryStatus = 'Pending' | 'Out for Delivery' | 'Delivered';
export type ReturnStatus = 'Pending' | 'Approved' | 'Rejected';
export type ProductCondition = 'Resalable' | 'Damaged' | 'Expired';
export type RestockStatus = 'Pending' | 'Restocked' | 'Not Restocked';

export interface Customer {
  customerId: number;
  customerName: string;
  customerType: CustomerType;
  phone: string;
  address: string;
  status: CustomerStatus;
}

export interface SalesRep {
  repId: number;
  repName: string;
  phone: string;
  email: string;
}

export interface CustomerAssignment {
  assignmentId: number;
  customerId: number;
  repId: number;
  startDate: string;
  endDate: string | null;
}

export interface Product {
  productId: number;
  productName: string;
  category: ProductCategory;
  unitPrice: number;
  reorderLevel: number;
}

export interface Warehouse {
  warehouseId: number;
  warehouseName: string;
  location: string;
}

export interface InventoryBatch {
  batchId: number;
  productId: number;
  warehouseId: number;
  batchNumber: string;
  expiryDate: string;
  availableQuantity: number;
}

export interface SalesOrder {
  orderId: number;
  customerId: number;
  repId: number;
  warehouseId: number;
  orderDate: string;
  orderStatus: OrderStatus;
  rejectionReason: string | null;
}

export interface OrderItem {
  orderItemId: number;
  orderId: number;
  productId: number;
  quantity: number;
  unitPrice: number;
}

export interface Dispatch {
  dispatchId: number;
  orderId: number;
  dispatchDate: string;
  deliveryPerson: string;
  deliveryStatus: DeliveryStatus;
}

export interface DispatchItem {
  dispatchItemId: number;
  dispatchId: number;
  orderItemId: number;
  batchId: number;
  quantityDispatched: number;
}

export interface SalesReturn {
  returnId: number;
  orderId: number;
  returnDate: string;
  returnStatus: ReturnStatus;
}

export interface ReturnItem {
  returnItemId: number;
  returnId: number;
  dispatchItemId: number;
  returnQuantity: number;
  returnReason: string;
  productCondition: ProductCondition | null;
  restockStatus: RestockStatus;
}

// ---------- derived / view projections ----------

export interface OrderItemDetail {
  orderItemId: number;
  orderId: number;
  productId: number;
  productName: string;
  category: ProductCategory;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  qtyDispatched: number;
  qtyOutstanding: number;
}

export interface OrderSummary {
  orderId: number;
  orderDate: string;
  orderStatus: OrderStatus;
  rejectionReason: string | null;
  customerId: number;
  customerName: string;
  repId: number;
  repName: string;
  warehouseId: number;
  warehouseName: string;
  itemCount: number;
  orderTotal: number;
  qtyOrdered: number;
  qtyDispatched: number;
  qtyOutstanding: number;
}

export interface BatchExpiryRow extends InventoryBatch {
  productName: string;
  warehouseName: string;
  daysToExpiry: number;
  expiryStatus: 'Expired' | 'Near Expiry' | 'OK';
}

export interface InventoryRow {
  warehouseId: number;
  warehouseName: string;
  productId: number;
  productName: string;
  category: ProductCategory;
  totalQuantity: number;
  saleableQuantity: number;
}

export interface LowStockRow {
  productId: number;
  productName: string;
  category: ProductCategory;
  reorderLevel: number;
  saleableQuantity: number;
}

export interface ReturnSummary {
  returnId: number;
  returnDate: string;
  returnStatus: ReturnStatus;
  orderId: number;
  customerName: string;
  itemLines: number;
  qtyReturned: number;
  qtyRestocked: number;
}

export interface ReturnItemDetail extends ReturnItem {
  dispatchId: number;
  orderId: number;
  productId: number;
  productName: string;
  batchNumber: string;
  quantityDispatched: number;
  returnable: number;
}

export interface DispatchItemDetail extends DispatchItem {
  productId: number;
  productName: string;
  batchNumber: string;
}

export interface DispatchDetail extends Dispatch {
  customerName: string;
  orderStatus: OrderStatus;
  items: DispatchItemDetail[];
}

export interface SalesLine {
  orderId: number;
  orderDate: string;
  customerId: number;
  customerName: string;
  repId: number;
  repName: string;
  productId: number;
  productName: string;
  category: ProductCategory;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface SalesByCustomer {
  customerId: number;
  customerName: string;
  orders: number;
  totalSales: number;
}

export interface SalesByProduct {
  productId: number;
  productName: string;
  category: ProductCategory;
  unitsSold: number;
  totalSales: number;
}

export interface SalesByRep {
  repId: number;
  repName: string;
  orders: number;
  totalSales: number;
}

// ---------- request payloads ----------

export interface OrderLineInput {
  productId: number;
  quantity: number;
}

export interface DispatchLineInput {
  orderItemId: number;
  batchId: number;
  quantity: number;
}

export interface ReturnLineInput {
  dispatchItemId: number;
  quantity: number;
  reason: string;
}

export interface NewCustomerInput {
  customerName: string;
  customerType: CustomerType;
  phone: string;
  address: string;
  status: CustomerStatus;
}

export interface NewRepInput {
  repName: string;
  phone: string;
  email: string;
}

export interface NewProductInput {
  productName: string;
  category: ProductCategory;
  unitPrice: number;
  reorderLevel: number;
}

export interface NewWarehouseInput {
  warehouseName: string;
  location: string;
}

export interface NewOrderInput {
  customerId: number;
  repId: number;
  warehouseId: number;
  items: OrderLineInput[];
}

export type UserRole = 'Admin' | 'SalesRep' | 'Ops' | 'Returns';

export interface SessionUser {
  role: UserRole;
  displayName: string;
  repId?: number;
}
