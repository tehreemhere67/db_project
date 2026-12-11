import dayjs from 'dayjs';
import type {
  Customer,
  CustomerAssignment,
  Dispatch,
  DispatchItem,
  InventoryBatch,
  OrderItem,
  Product,
  ReturnItem,
  SalesOrder,
  SalesRep,
  SalesReturn,
  Warehouse,
} from '@/types';

export const today = () => dayjs().format('YYYY-MM-DD');
export const daysFromToday = (days: number) => dayjs().add(days, 'day').format('YYYY-MM-DD');

/**
 * In-memory copy of the seeded database. It mirrors the tables in
 * 01_schema_dbdesigner.sql so the UI can be built and demonstrated before the
 * group's backend exists. Swap VITE_API_MODE=real to hit the REST API instead.
 */
export class MockDb {
  warehouses: Warehouse[] = [
    { warehouseId: 1, warehouseName: 'Karachi Central', location: 'SITE Area, Karachi' },
    { warehouseId: 2, warehouseName: 'Lahore Depot', location: 'Gulberg III, Lahore' },
  ];

  reps: SalesRep[] = [
    { repId: 1, repName: 'Ayesha Khan', phone: '0300-1234567', email: 'ayesha.khan@dist.pk' },
    { repId: 2, repName: 'Bilal Ahmed', phone: '0301-7654321', email: 'bilal.ahmed@dist.pk' },
    { repId: 3, repName: 'Sana Malik', phone: '0302-5550101', email: 'sana.malik@dist.pk' },
  ];

  customers: Customer[] = [
    {
      customerId: 1,
      customerName: 'Al-Shifa Medical Store',
      customerType: 'Pharmacy',
      phone: '0321-1112233',
      address: 'Block 6, Gulshan-e-Iqbal, Karachi',
      status: 'Active',
    },
    {
      customerId: 2,
      customerName: 'Metro Mart',
      customerType: 'Retailer',
      phone: '0333-4455667',
      address: 'Tariq Road, Karachi',
      status: 'Active',
    },
    {
      customerId: 3,
      customerName: 'Qureshi Traders',
      customerType: 'Wholesaler',
      phone: '0345-7788990',
      address: 'Jodia Bazar, Karachi',
      status: 'Active',
    },
    {
      customerId: 4,
      customerName: 'City Care Hospital',
      customerType: 'Institutional',
      phone: '042-35771234',
      address: 'Jail Road, Lahore',
      status: 'Active',
    },
    {
      customerId: 5,
      customerName: 'Hyperstar Express',
      customerType: 'Modern Trade',
      phone: '042-35880011',
      address: 'MM Alam Road, Lahore',
      status: 'Active',
    },
    {
      customerId: 6,
      customerName: 'DawaBazaar Online',
      customerType: 'E-commerce',
      phone: '021-34567890',
      address: 'Clifton Block 2, Karachi',
      status: 'Inactive',
    },
    {
      customerId: 7,
      customerName: 'Noon Pharmacy',
      customerType: 'Pharmacy',
      phone: '0300-9988776',
      address: 'Bahria Town, Lahore',
      status: 'Active',
    },
  ];

  assignments: CustomerAssignment[] = [
    { assignmentId: 1, customerId: 1, repId: 1, startDate: daysFromToday(-120), endDate: null },
    { assignmentId: 2, customerId: 2, repId: 2, startDate: daysFromToday(-90), endDate: null },
    { assignmentId: 3, customerId: 3, repId: 1, startDate: daysFromToday(-60), endDate: null },
    { assignmentId: 4, customerId: 4, repId: 3, startDate: daysFromToday(-45), endDate: null },
    { assignmentId: 5, customerId: 5, repId: 2, startDate: daysFromToday(-30), endDate: null },
    { assignmentId: 6, customerId: 7, repId: 3, startDate: daysFromToday(-20), endDate: null },
    { assignmentId: 7, customerId: 6, repId: 1, startDate: daysFromToday(-200), endDate: daysFromToday(-10) },
    { assignmentId: 8, customerId: 2, repId: 1, startDate: daysFromToday(-300), endDate: daysFromToday(-90) },
  ];

  products: Product[] = [
    { productId: 1, productName: 'Paracetamol 500mg', category: 'Pharmaceutical', unitPrice: 120, reorderLevel: 200 },
    { productId: 2, productName: 'Amoxicillin 250mg', category: 'Pharmaceutical', unitPrice: 250, reorderLevel: 150 },
    { productId: 3, productName: 'Omeprazole 20mg', category: 'Pharmaceutical', unitPrice: 340, reorderLevel: 100 },
    { productId: 4, productName: 'Vitamin C 1000mg', category: 'Pharmaceutical', unitPrice: 180, reorderLevel: 120 },
    { productId: 5, productName: 'Soap Bar 100g', category: 'FMCG', unitPrice: 85, reorderLevel: 300 },
    { productId: 6, productName: 'Biscuit Pack 120g', category: 'FMCG', unitPrice: 60, reorderLevel: 400 },
  ];

  batches: InventoryBatch[] = [
    { batchId: 1, productId: 1, warehouseId: 1, batchNumber: 'P1-2601', expiryDate: daysFromToday(365), availableQuantity: 405 },
    { batchId: 2, productId: 1, warehouseId: 1, batchNumber: 'P1-2512', expiryDate: daysFromToday(120), availableQuantity: 180 },
    { batchId: 3, productId: 1, warehouseId: 2, batchNumber: 'P1-2602', expiryDate: daysFromToday(300), availableQuantity: 240 },
    { batchId: 4, productId: 2, warehouseId: 1, batchNumber: 'P2-2509', expiryDate: daysFromToday(60), availableQuantity: 50 },
    { batchId: 5, productId: 2, warehouseId: 1, batchNumber: 'P2-2501', expiryDate: daysFromToday(-5), availableQuantity: 90 },
    { batchId: 6, productId: 3, warehouseId: 1, batchNumber: 'P3-2601', expiryDate: daysFromToday(420), availableQuantity: 60 },
    { batchId: 7, productId: 4, warehouseId: 1, batchNumber: 'P4-2601', expiryDate: daysFromToday(200), availableQuantity: 45 },
    { batchId: 8, productId: 4, warehouseId: 2, batchNumber: 'P4-2602', expiryDate: daysFromToday(250), availableQuantity: 80 },
    { batchId: 9, productId: 5, warehouseId: 1, batchNumber: 'P5-2601', expiryDate: daysFromToday(500), availableQuantity: 900 },
    { batchId: 10, productId: 5, warehouseId: 2, batchNumber: 'P5-2602', expiryDate: daysFromToday(480), availableQuantity: 300 },
    { batchId: 11, productId: 6, warehouseId: 1, batchNumber: 'P6-2601', expiryDate: daysFromToday(150), availableQuantity: 190 },
    { batchId: 12, productId: 6, warehouseId: 2, batchNumber: 'P6-2602', expiryDate: daysFromToday(-2), availableQuantity: 100 },
  ];

  orders: SalesOrder[] = [
    { orderId: 1, customerId: 1, repId: 1, warehouseId: 1, orderDate: daysFromToday(-40), orderStatus: 'Completed', rejectionReason: null },
    { orderId: 2, customerId: 2, repId: 2, warehouseId: 1, orderDate: daysFromToday(-30), orderStatus: 'Rejected', rejectionReason: 'Credit limit exceeded' },
    { orderId: 3, customerId: 3, repId: 1, warehouseId: 1, orderDate: daysFromToday(-3), orderStatus: 'Pending', rejectionReason: null },
    { orderId: 4, customerId: 4, repId: 3, warehouseId: 2, orderDate: daysFromToday(-2), orderStatus: 'Confirmed', rejectionReason: null },
    { orderId: 5, customerId: 5, repId: 2, warehouseId: 1, orderDate: daysFromToday(-6), orderStatus: 'Partially Fulfilled', rejectionReason: null },
    { orderId: 6, customerId: 1, repId: 1, warehouseId: 1, orderDate: daysFromToday(-10), orderStatus: 'Cancelled', rejectionReason: null },
    { orderId: 7, customerId: 7, repId: 3, warehouseId: 2, orderDate: daysFromToday(-1), orderStatus: 'Pending', rejectionReason: null },
    { orderId: 8, customerId: 2, repId: 2, warehouseId: 1, orderDate: daysFromToday(-1), orderStatus: 'Pending', rejectionReason: null },
  ];

  orderItems: OrderItem[] = [
    { orderItemId: 1, orderId: 1, productId: 1, quantity: 100, unitPrice: 120 },
    { orderItemId: 2, orderId: 1, productId: 2, quantity: 40, unitPrice: 250 },
    { orderItemId: 3, orderId: 2, productId: 5, quantity: 50, unitPrice: 85 },
    { orderItemId: 4, orderId: 2, productId: 6, quantity: 100, unitPrice: 60 },
    { orderItemId: 5, orderId: 3, productId: 1, quantity: 60, unitPrice: 120 },
    { orderItemId: 6, orderId: 3, productId: 3, quantity: 20, unitPrice: 340 },
    { orderItemId: 7, orderId: 4, productId: 4, quantity: 30, unitPrice: 180 },
    { orderItemId: 8, orderId: 4, productId: 5, quantity: 40, unitPrice: 85 },
    { orderItemId: 9, orderId: 5, productId: 2, quantity: 50, unitPrice: 250 },
    { orderItemId: 10, orderId: 5, productId: 6, quantity: 120, unitPrice: 60 },
    { orderItemId: 11, orderId: 6, productId: 1, quantity: 10, unitPrice: 120 },
    { orderItemId: 12, orderId: 7, productId: 3, quantity: 10, unitPrice: 340 },
    { orderItemId: 13, orderId: 7, productId: 4, quantity: 5, unitPrice: 180 },
    { orderItemId: 14, orderId: 8, productId: 5, quantity: 25, unitPrice: 85 },
  ];

  dispatches: Dispatch[] = [
    { dispatchId: 1, orderId: 1, dispatchDate: daysFromToday(-38), deliveryPerson: 'Rider Imran', deliveryStatus: 'Delivered' },
    { dispatchId: 2, orderId: 5, dispatchDate: daysFromToday(-4), deliveryPerson: 'Rider Waqas', deliveryStatus: 'Out for Delivery' },
  ];

  dispatchItems: DispatchItem[] = [
    { dispatchItemId: 1, dispatchId: 1, orderItemId: 1, batchId: 1, quantityDispatched: 100 },
    { dispatchItemId: 2, dispatchId: 1, orderItemId: 2, batchId: 4, quantityDispatched: 40 },
    { dispatchItemId: 3, dispatchId: 2, orderItemId: 9, batchId: 4, quantityDispatched: 30 },
    { dispatchItemId: 4, dispatchId: 2, orderItemId: 10, batchId: 11, quantityDispatched: 60 },
  ];

  returns: SalesReturn[] = [
    { returnId: 1, orderId: 5, returnDate: daysFromToday(-2), returnStatus: 'Pending' },
    { returnId: 2, orderId: 1, returnDate: daysFromToday(-20), returnStatus: 'Approved' },
    { returnId: 3, orderId: 5, returnDate: daysFromToday(-3), returnStatus: 'Rejected' },
  ];

  returnItems: ReturnItem[] = [
    { returnItemId: 1, returnId: 1, dispatchItemId: 3, returnQuantity: 10, returnReason: 'Damaged in transit', productCondition: null, restockStatus: 'Pending' },
    { returnItemId: 2, returnId: 1, dispatchItemId: 4, returnQuantity: 20, returnReason: 'Near expiry on arrival', productCondition: null, restockStatus: 'Pending' },
    { returnItemId: 3, returnId: 2, dispatchItemId: 1, returnQuantity: 5, returnReason: 'Customer refused delivery', productCondition: 'Resalable', restockStatus: 'Restocked' },
    { returnItemId: 4, returnId: 3, dispatchItemId: 3, returnQuantity: 5, returnReason: 'Not our product', productCondition: 'Resalable', restockStatus: 'Not Restocked' },
  ];

  nextId<T>(rows: T[], key: keyof T & string): number {
    return rows.reduce((max, row) => Math.max(max, Number((row as Record<string, unknown>)[key] ?? 0)), 0) + 1;
  }
}
