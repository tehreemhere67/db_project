import dayjs from 'dayjs';
import { ApiError } from '@/api/client';
import type { ApiClient, DashboardStats, ReturnableRow } from '@/api/client';
import { LOW_STOCK_WINDOW_DAYS } from '@/constants';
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
import { MockDb, today } from './db';

const delay = (ms = 120) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const sum = (nums: number[]) => nums.reduce((a, b) => a + b, 0);

function fail(message: string): never {
  throw new ApiError(message);
}

/** Mock implementation of the API contract, mirroring the SQL triggers and procedures. */
export class MockApi implements ApiClient {
  private db = new MockDb();

  // ---------------------------------------------------------------- helpers
  private customer(id: number): Customer {
    const row = this.db.customers.find((c) => c.customerId === id);
    return row ?? fail(`Customer ${id} not found`);
  }

  private rep(id: number): SalesRep {
    const row = this.db.reps.find((r) => r.repId === id);
    return row ?? fail(`Representative ${id} not found`);
  }

  private product(id: number): Product {
    const row = this.db.products.find((p) => p.productId === id);
    return row ?? fail(`Product ${id} not found`);
  }

  private warehouse(id: number): Warehouse {
    const row = this.db.warehouses.find((w) => w.warehouseId === id);
    return row ?? fail(`Warehouse ${id} not found`);
  }

  private order(id: number): SalesOrder {
    const row = this.db.orders.find((o) => o.orderId === id);
    return row ?? fail(`Order ${id} not found`);
  }

  private dispatch(id: number): Dispatch {
    const row = this.db.dispatches.find((d) => d.dispatchId === id);
    return row ?? fail(`Dispatch ${id} not found`);
  }

  private salesReturn(id: number): SalesReturn {
    const row = this.db.returns.find((r) => r.returnId === id);
    return row ?? fail(`Return ${id} not found`);
  }

  private openAssignment(customerId: number): CustomerAssignment | undefined {
    return this.db.assignments.find((a) => a.customerId === customerId && a.endDate === null);
  }

  /** fn_qty_dispatched */
  private qtyDispatched(orderItemId: number): number {
    return sum(
      this.db.dispatchItems.filter((d) => d.orderItemId === orderItemId).map((d) => d.quantityDispatched),
    );
  }

  /** fn_qty_returned - pending and approved returns consume the returnable quantity */
  private qtyReturned(dispatchItemId: number): number {
    const ids = this.db.returns
      .filter((r) => r.returnStatus !== 'Rejected')
      .map((r) => r.returnId);
    return sum(
      this.db.returnItems
        .filter((i) => i.dispatchItemId === dispatchItemId && ids.includes(i.returnId))
        .map((i) => i.returnQuantity),
    );
  }

  /** fn_qty_returnable */
  private qtyReturnable(dispatchItemId: number): number {
    const item = this.db.dispatchItems.find((d) => d.dispatchItemId === dispatchItemId);
    if (!item) return 0;
    return Math.max(0, item.quantityDispatched - this.qtyReturned(dispatchItemId));
  }

  /** fn_available_stock - non-expired quantity in one warehouse */
  private availableStockSync(productId: number, warehouseId: number): number {
    return sum(
      this.db.batches
        .filter(
          (b) =>
            b.productId === productId &&
            b.warehouseId === warehouseId &&
            dayjs(b.expiryDate).isAfter(dayjs(today()), 'day'),
        )
        .map((b) => b.availableQuantity),
    );
  }

  private orderItems(orderId: number) {
    return this.db.orderItems.filter((i) => i.orderId === orderId);
  }

  private recalculateOrderStatus(orderId: number) {
    const order = this.order(orderId);
    const lines = this.orderItems(orderId);
    const allDone = lines.every((line) => this.qtyDispatched(line.orderItemId) >= line.quantity);
    order.orderStatus = allDone ? 'Completed' : 'Partially Fulfilled';
  }

  // -------------------------------------------------------------- customers
  async listCustomers(): Promise<Customer[]> {
    await delay();
    return copy(this.db.customers);
  }

  async createCustomer(input: NewCustomerInput): Promise<Customer> {
    await delay();
    if (!input.customerName.trim()) fail('Customer name is required');
    const row: Customer = {
      customerId: this.db.nextId(this.db.customers, 'customerId'),
      ...input,
    };
    this.db.customers.push(row);
    return copy(row);
  }

  async updateCustomer(customerId: number, input: NewCustomerInput): Promise<Customer> {
    await delay();
    const row = this.customer(customerId);
    Object.assign(row, input);
    return copy(row);
  }

  async setCustomerStatus(customerId: number, status: CustomerStatus): Promise<Customer> {
    await delay();
    const row = this.customer(customerId);
    row.status = status;
    if (status === 'Inactive') {
      this.db.assignments
        .filter((a) => a.customerId === customerId && a.endDate === null)
        .forEach((a) => {
          a.endDate = today();
        });
    }
    return copy(row);
  }

  // -------------------------------------------------------- reps/assignments
  async listReps(): Promise<SalesRep[]> {
    await delay();
    return copy(this.db.reps);
  }

  async createRep(input: NewRepInput): Promise<SalesRep> {
    await delay();
    if (!input.repName.trim()) fail('Representative name is required');
    if (this.db.reps.some((r) => r.email.toLowerCase() === input.email.toLowerCase())) {
      fail(`duplicate key value violates unique constraint "sales_representative_email_key"`);
    }
    const row: SalesRep = { repId: this.db.nextId(this.db.reps, 'repId'), ...input };
    this.db.reps.push(row);
    return copy(row);
  }

  async updateRep(repId: number, input: NewRepInput): Promise<SalesRep> {
    await delay();
    const row = this.rep(repId);
    Object.assign(row, input);
    return copy(row);
  }

  async listAssignments(customerId?: number): Promise<CustomerAssignment[]> {
    await delay();
    const rows = customerId
      ? this.db.assignments.filter((a) => a.customerId === customerId)
      : this.db.assignments;
    return copy([...rows].sort((a, b) => (a.startDate < b.startDate ? 1 : -1)));
  }

  async assignCustomer(customerId: number, repId: number, startDate?: string): Promise<CustomerAssignment> {
    await delay();
    this.customer(customerId);
    this.rep(repId);
    const start = startDate ?? today();
    const open = this.openAssignment(customerId);
    if (open && dayjs(start).isBefore(dayjs(open.startDate), 'day')) {
      return fail(
        `new row for relation "customer_assignment" violates check constraint "ck_assignment_dates"`,
      );
    }
    if (open) open.endDate = start;
    const row: CustomerAssignment = {
      assignmentId: this.db.nextId(this.db.assignments, 'assignmentId'),
      customerId,
      repId,
      startDate: start,
      endDate: null,
    };
    this.db.assignments.push(row);
    return copy(row);
  }

  // ---------------------------------------------------- catalogue/warehouses
  async listProducts(): Promise<Product[]> {
    await delay();
    return copy(this.db.products);
  }

  async createProduct(input: NewProductInput): Promise<Product> {
    await delay();
    if (!input.productName.trim()) fail('Product name is required');
    if (this.db.products.some((p) => p.productName.toLowerCase() === input.productName.toLowerCase())) {
      fail('duplicate key value violates unique constraint "product_product_name_key"');
    }
    if (input.unitPrice <= 0) fail('new row violates check constraint "ck_product_price"');
    if (input.reorderLevel < 0) fail('new row violates check constraint "ck_product_reorder"');
    const row: Product = { productId: this.db.nextId(this.db.products, 'productId'), ...input };
    this.db.products.push(row);
    return copy(row);
  }

  async updateProduct(productId: number, input: NewProductInput): Promise<Product> {
    await delay();
    const row = this.product(productId);
    if (input.unitPrice <= 0) fail('new row violates check constraint "ck_product_price"');
    Object.assign(row, input);
    return copy(row);
  }

  async listWarehouses(): Promise<Warehouse[]> {
    await delay();
    return copy(this.db.warehouses);
  }

  async createWarehouse(input: NewWarehouseInput): Promise<Warehouse> {
    await delay();
    if (this.db.warehouses.some((w) => w.warehouseName.toLowerCase() === input.warehouseName.toLowerCase())) {
      fail('duplicate key value violates unique constraint "warehouse_warehouse_name_key"');
    }
    const row: Warehouse = { warehouseId: this.db.nextId(this.db.warehouses, 'warehouseId'), ...input };
    this.db.warehouses.push(row);
    return copy(row);
  }

  // ----------------------------------------------------------------- inventory
  async listBatches(params?: { productId?: number; warehouseId?: number }): Promise<InventoryBatch[]> {
    await delay();
    let rows = this.db.batches;
    if (params?.productId) rows = rows.filter((b) => b.productId === params.productId);
    if (params?.warehouseId) rows = rows.filter((b) => b.warehouseId === params.warehouseId);
    return copy(rows);
  }

  async listBatchExpiry(): Promise<BatchExpiryRow[]> {
    await delay();
    return this.db.batches.map((b) => {
      const days = dayjs(b.expiryDate).diff(dayjs(today()), 'day');
      const expiryStatus: BatchExpiryRow['expiryStatus'] =
        days <= 0 ? 'Expired' : days <= LOW_STOCK_WINDOW_DAYS ? 'Near Expiry' : 'OK';
      return {
        ...copy(b),
        productName: this.product(b.productId).productName,
        warehouseName: this.warehouse(b.warehouseId).warehouseName,
        daysToExpiry: days,
        expiryStatus,
      };
    });
  }

  async listInventory(): Promise<InventoryRow[]> {
    await delay();
    const rows = new Map<string, InventoryRow>();
    for (const batch of this.db.batches) {
      const key = `${batch.warehouseId}:${batch.productId}`;
      const product = this.product(batch.productId);
      const existing = rows.get(key) ?? {
        warehouseId: batch.warehouseId,
        warehouseName: this.warehouse(batch.warehouseId).warehouseName,
        productId: batch.productId,
        productName: product.productName,
        category: product.category,
        totalQuantity: 0,
        saleableQuantity: 0,
      };
      existing.totalQuantity += batch.availableQuantity;
      if (dayjs(batch.expiryDate).isAfter(dayjs(today()), 'day')) {
        existing.saleableQuantity += batch.availableQuantity;
      }
      rows.set(key, existing);
    }
    return [...rows.values()].sort((a, b) => a.productName.localeCompare(b.productName));
  }

  async listLowStock(): Promise<LowStockRow[]> {
    await delay();
    const result: LowStockRow[] = [];
    for (const product of this.db.products) {
      const saleable = sum(
        this.db.batches
          .filter(
            (b) => b.productId === product.productId && dayjs(b.expiryDate).isAfter(dayjs(today()), 'day'),
          )
          .map((b) => b.availableQuantity),
      );
      if (saleable < product.reorderLevel) {
        result.push({
          productId: product.productId,
          productName: product.productName,
          category: product.category,
          reorderLevel: product.reorderLevel,
          saleableQuantity: saleable,
        });
      }
    }
    return result;
  }

  async availableStock(productId: number, warehouseId: number): Promise<number> {
    await delay();
    return this.availableStockSync(productId, warehouseId);
  }

  // -------------------------------------------------------------------- orders
  private buildSummary(order: SalesOrder): OrderSummary {
    const lines = this.orderItems(order.orderId);
    const dispatched = lines.map((l) => this.qtyDispatched(l.orderItemId));
    const ordered = sum(lines.map((l) => l.quantity));
    return {
      orderId: order.orderId,
      orderDate: order.orderDate,
      orderStatus: order.orderStatus,
      rejectionReason: order.rejectionReason,
      customerId: order.customerId,
      customerName: this.customer(order.customerId).customerName,
      repId: order.repId,
      repName: this.rep(order.repId).repName,
      warehouseId: order.warehouseId,
      warehouseName: this.warehouse(order.warehouseId).warehouseName,
      itemCount: lines.length,
      orderTotal: sum(lines.map((l) => l.quantity * l.unitPrice)),
      qtyOrdered: ordered,
      qtyDispatched: sum(dispatched),
      qtyOutstanding: sum(lines.map((l, i) => l.quantity - dispatched[i])),
    };
  }

  async listOrders(params?: {
    status?: OrderStatus;
    customerId?: number;
    repId?: number;
  }): Promise<OrderSummary[]> {
    await delay();
    let orders = [...this.db.orders];
    if (params?.status) orders = orders.filter((o) => o.orderStatus === params.status);
    if (params?.customerId) orders = orders.filter((o) => o.customerId === params.customerId);
    if (params?.repId) orders = orders.filter((o) => o.repId === params.repId);
    return orders.sort((a, b) => b.orderId - a.orderId).map((o) => this.buildSummary(o));
  }

  async getOrder(orderId: number): Promise<{ summary: OrderSummary; items: OrderItemDetail[] }> {
    await delay();
    const order = this.order(orderId);
    const items = this.orderItems(orderId).map((line) => {
      const product = this.product(line.productId);
      const dispatched = this.qtyDispatched(line.orderItemId);
      return {
        orderItemId: line.orderItemId,
        orderId: line.orderId,
        productId: line.productId,
        productName: product.productName,
        category: product.category,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: line.quantity * line.unitPrice,
        qtyDispatched: dispatched,
        qtyOutstanding: line.quantity - dispatched,
      };
    });
    return { summary: this.buildSummary(order), items };
  }

  async createOrder(input: NewOrderInput): Promise<SalesOrder> {
    await delay();
    if (!input.items.length) fail('An order must contain at least one item');
    const customer = this.customer(input.customerId);
    if (customer.status !== 'Active') {
      fail(`Customer ${customer.customerId} is inactive and cannot be used for new orders`);
    }
    this.rep(input.repId);
    this.warehouse(input.warehouseId);
    const assignment = this.openAssignment(input.customerId);
    if (!assignment || assignment.repId !== input.repId) {
      fail(`Customer ${input.customerId} is not currently assigned to representative ${input.repId}`);
    }
    const seen = new Set<number>();
    for (const line of input.items) {
      if (line.quantity <= 0) fail('new row violates check constraint "ck_order_item_quantity"');
      if (seen.has(line.productId)) fail('A product can appear only once in an order');
      seen.add(line.productId);
      this.product(line.productId);
    }
    const order: SalesOrder = {
      orderId: this.db.nextId(this.db.orders, 'orderId'),
      customerId: input.customerId,
      repId: input.repId,
      warehouseId: input.warehouseId,
      orderDate: today(),
      orderStatus: 'Pending',
      rejectionReason: null,
    };
    this.db.orders.push(order);
    for (const line of input.items) {
      this.db.orderItems.push({
        orderItemId: this.db.nextId(this.db.orderItems, 'orderItemId'),
        orderId: order.orderId,
        productId: line.productId,
        quantity: line.quantity,
        unitPrice: this.product(line.productId).unitPrice, // trigger T3 snapshot
      });
    }
    return copy(order);
  }

  async confirmOrder(orderId: number): Promise<void> {
    await delay();
    const order = this.order(orderId);
    if (order.orderStatus !== 'Pending') {
      fail(`Invalid status change for order ${orderId}: ${order.orderStatus} -> Confirmed`);
    }
    const lines = this.orderItems(orderId);
    if (!lines.length) fail(`Order ${orderId} has no items and cannot be confirmed`);
    for (const line of lines) {
      const available = this.availableStockSync(line.productId, order.warehouseId);
      if (available < line.quantity) {
        fail(
          `Insufficient non-expired stock for ${this.product(line.productId).productName} (requested ${
            line.quantity
          }, available ${available})`,
        );
      }
    }
    order.orderStatus = 'Confirmed';
  }

  async rejectOrder(orderId: number, reason: string): Promise<void> {
    await delay();
    const order = this.order(orderId);
    if (order.orderStatus !== 'Pending') {
      fail(`Invalid status change for order ${orderId}: ${order.orderStatus} -> Rejected`);
    }
    if (!reason.trim()) fail('A rejected order must record the reason for its rejection');
    order.orderStatus = 'Rejected';
    order.rejectionReason = reason.trim();
  }

  async cancelOrder(orderId: number): Promise<void> {
    await delay();
    const order = this.order(orderId);
    if (!['Pending', 'Confirmed'].includes(order.orderStatus)) {
      fail(`Invalid status change for order ${orderId}: ${order.orderStatus} -> Cancelled`);
    }
    const dispatchIds = this.db.dispatches.filter((d) => d.orderId === orderId).map((d) => d.dispatchId);
    if (this.db.dispatchItems.some((d) => dispatchIds.includes(d.dispatchId))) {
      fail(`Order ${orderId} has already been dispatched and cannot be cancelled`);
    }
    order.orderStatus = 'Cancelled';
  }

  // ---------------------------------------------------------------- dispatches
  private buildDispatchDetail(dispatch: Dispatch): DispatchDetail {
    const order = this.order(dispatch.orderId);
    const items = this.db.dispatchItems
      .filter((di) => di.dispatchId === dispatch.dispatchId)
      .map((di) => {
        const orderItem = this.db.orderItems.find((oi) => oi.orderItemId === di.orderItemId);
        const productId = orderItem?.productId ?? 0;
        const batch = this.db.batches.find((b) => b.batchId === di.batchId);
        return {
          ...copy(di),
          productId,
          productName: productId ? this.product(productId).productName : 'unknown',
          batchNumber: batch?.batchNumber ?? 'unknown',
        };
      });
    return {
      ...copy(dispatch),
      customerName: this.customer(order.customerId).customerName,
      orderStatus: order.orderStatus,
      items,
    };
  }

  async listDispatches(orderId?: number): Promise<DispatchDetail[]> {
    await delay();
    const rows = orderId
      ? this.db.dispatches.filter((d) => d.orderId === orderId)
      : this.db.dispatches;
    return copy(rows.sort((a, b) => b.dispatchId - a.dispatchId).map((d) => this.buildDispatchDetail(d)));
  }

  async getDispatch(dispatchId: number): Promise<DispatchDetail> {
    await delay();
    return copy(this.buildDispatchDetail(this.dispatch(dispatchId)));
  }

  async createDispatch(
    orderId: number,
    deliveryPerson: string,
    items: DispatchLineInput[],
  ): Promise<Dispatch> {
    await delay();
    const order = this.order(orderId);
    if (!['Confirmed', 'Partially Fulfilled'].includes(order.orderStatus)) {
      fail(
        `Order ${orderId} is ${order.orderStatus} - dispatch is allowed only for Confirmed or Partially Fulfilled orders`,
      );
    }
    if (!items.length) fail('A dispatch must contain at least one item');
    if (!deliveryPerson.trim()) fail('The delivery person is required');

    // validate everything before mutating anything (one transaction)
    const remainingBatch = new Map<number, number>();
    for (const line of items) {
      const orderItem = this.db.orderItems.find((oi) => oi.orderItemId === line.orderItemId);
      if (!orderItem || orderItem.orderId !== orderId) {
        fail(`Order item ${line.orderItemId} does not belong to the order of dispatch`);
      }
      const batch = this.db.batches.find((b) => b.batchId === line.batchId);
      if (!batch) fail(`Batch ${line.batchId} not found`);
      if (batch.productId !== orderItem.productId) {
        fail(`Batch ${line.batchId} is a different product from order item ${line.orderItemId}`);
      }
      if (batch.warehouseId !== order.warehouseId) {
        fail(`Batch ${line.batchId} is not stored in the warehouse assigned to order ${orderId}`);
      }
      if (!dayjs(batch.expiryDate).isAfter(dayjs(today()), 'day')) {
        fail(`Batch ${line.batchId} is expired (expiry ${batch.expiryDate}) and cannot be dispatched`);
      }
      if (line.quantity <= 0) fail('new row violates check constraint "ck_dispatch_item_quantity"');
      const remaining = remainingBatch.has(batch.batchId)
        ? remainingBatch.get(batch.batchId)!
        : batch.availableQuantity;
      if (remaining < line.quantity) {
        fail(`Batch ${line.batchId} has only ${remaining} units available (requested ${line.quantity})`);
      }
      if (this.qtyDispatched(line.orderItemId) + line.quantity > orderItem.quantity) {
        fail(
          `Dispatching ${line.quantity} would exceed the ordered quantity ${orderItem.quantity} of order item ${line.orderItemId}`,
        );
      }
      remainingBatch.set(batch.batchId, remaining - line.quantity);
    }

    const dispatch: Dispatch = {
      dispatchId: this.db.nextId(this.db.dispatches, 'dispatchId'),
      orderId,
      dispatchDate: today(),
      deliveryPerson: deliveryPerson.trim(),
      deliveryStatus: 'Pending',
    };
    this.db.dispatches.push(dispatch);
    for (const line of items) {
      this.db.dispatchItems.push({
        dispatchItemId: this.db.nextId(this.db.dispatchItems, 'dispatchItemId'),
        dispatchId: dispatch.dispatchId,
        orderItemId: line.orderItemId,
        batchId: line.batchId,
        quantityDispatched: line.quantity,
      });
      const batch = this.db.batches.find((b) => b.batchId === line.batchId)!;
      batch.availableQuantity -= line.quantity; // trigger T7
    }
    this.recalculateOrderStatus(orderId);
    return copy(dispatch);
  }

  async updateDeliveryStatus(dispatchId: number, status: DeliveryStatus): Promise<void> {
    await delay();
    const row = this.dispatch(dispatchId);
    const rank: DeliveryStatus[] = ['Pending', 'Out for Delivery', 'Delivered'];
    if (rank.indexOf(status) < rank.indexOf(row.deliveryStatus)) {
      fail(`Delivery status cannot go back from ${row.deliveryStatus} to ${status}`);
    }
    row.deliveryStatus = status;
  }

  // ------------------------------------------------------------------ returns
  private buildReturnSummary(row: SalesReturn): ReturnSummary {
    const order = this.order(row.orderId);
    const items = this.db.returnItems.filter((i) => i.returnId === row.returnId);
    return {
      returnId: row.returnId,
      returnDate: row.returnDate,
      returnStatus: row.returnStatus,
      orderId: row.orderId,
      customerName: this.customer(order.customerId).customerName,
      itemLines: items.length,
      qtyReturned: sum(items.map((i) => i.returnQuantity)),
      qtyRestocked: sum(items.filter((i) => i.restockStatus === 'Restocked').map((i) => i.returnQuantity)),
    };
  }

  async listReturns(params?: { status?: ReturnStatus }): Promise<ReturnSummary[]> {
    await delay();
    let rows = this.db.returns;
    if (params?.status) rows = rows.filter((r) => r.returnStatus === params.status);
    return copy([...rows].sort((a, b) => b.returnId - a.returnId).map((r) => this.buildReturnSummary(r)));
  }

  async getReturn(returnId: number): Promise<{ summary: ReturnSummary; items: ReturnItemDetail[] }> {
    await delay();
    const row = this.salesReturn(returnId);
    const items = this.db.returnItems
      .filter((i) => i.returnId === returnId)
      .map((item) => {
        const dispatchItem = this.db.dispatchItems.find((d) => d.dispatchItemId === item.dispatchItemId)!;
        const dispatchRow = this.dispatch(dispatchItem.dispatchId);
        const orderItem = this.db.orderItems.find((oi) => oi.orderItemId === dispatchItem.orderItemId)!;
        const batch = this.db.batches.find((b) => b.batchId === dispatchItem.batchId)!;
        return {
          ...copy(item),
          dispatchId: dispatchRow.dispatchId,
          orderId: dispatchRow.orderId,
          productId: orderItem.productId,
          productName: this.product(orderItem.productId).productName,
          batchNumber: batch.batchNumber,
          quantityDispatched: dispatchItem.quantityDispatched,
          returnable: this.qtyReturnable(dispatchItem.dispatchItemId),
        };
      });
    return { summary: this.buildReturnSummary(row), items };
  }

  async listReturnableForOrder(orderId: number): Promise<ReturnableRow[]> {
    await delay();
    this.order(orderId);
    const dispatchIds = this.db.dispatches.filter((d) => d.orderId === orderId).map((d) => d.dispatchId);
    return this.db.dispatchItems
      .filter((di) => dispatchIds.includes(di.dispatchId))
      .map((di) => {
        const orderItem = this.db.orderItems.find((oi) => oi.orderItemId === di.orderItemId)!;
        const batch = this.db.batches.find((b) => b.batchId === di.batchId)!;
        return {
          dispatchItemId: di.dispatchItemId,
          dispatchId: di.dispatchId,
          orderItemId: di.orderItemId,
          productId: orderItem.productId,
          productName: this.product(orderItem.productId).productName,
          batchNumber: batch.batchNumber,
          quantityDispatched: di.quantityDispatched,
          qtyReturned: this.qtyReturned(di.dispatchItemId),
          returnable: this.qtyReturnable(di.dispatchItemId),
        };
      });
  }

  async createReturn(orderId: number, items: ReturnLineInput[]): Promise<SalesReturn> {
    await delay();
    this.order(orderId);
    const dispatchIds = this.db.dispatches.filter((d) => d.orderId === orderId).map((d) => d.dispatchId);
    if (!dispatchIds.length) fail(`Order ${orderId} has no dispatch, so nothing can be returned`);
    if (!items.length) fail('A return must contain at least one item');

    const working = new Map<number, number>();
    for (const line of items) {
      const dispatchItem = this.db.dispatchItems.find((d) => d.dispatchItemId === line.dispatchItemId);
      if (!dispatchItem || !dispatchIds.includes(dispatchItem.dispatchId)) {
        fail(`Dispatch item ${line.dispatchItemId} does not belong to order ${orderId}`);
      }
      if (line.quantity <= 0) fail('new row violates check constraint "ck_return_item_quantity"');
      if (!line.reason.trim()) fail('Every returned item must include a reason for the return');
      const returnable = working.has(line.dispatchItemId)
        ? working.get(line.dispatchItemId)!
        : this.qtyReturnable(line.dispatchItemId);
      if (line.quantity > returnable) {
        fail(
          `Return quantity ${line.quantity} exceeds returnable quantity ${returnable} for dispatch item ${line.dispatchItemId}`,
        );
      }
      working.set(line.dispatchItemId, returnable - line.quantity);
    }

    const row: SalesReturn = {
      returnId: this.db.nextId(this.db.returns, 'returnId'),
      orderId,
      returnDate: today(),
      returnStatus: 'Pending',
    };
    this.db.returns.push(row);
    for (const line of items) {
      this.db.returnItems.push({
        returnItemId: this.db.nextId(this.db.returnItems, 'returnItemId'),
        returnId: row.returnId,
        dispatchItemId: line.dispatchItemId,
        returnQuantity: line.quantity,
        returnReason: line.reason.trim(),
        productCondition: null,
        restockStatus: 'Pending',
      });
    }
    return copy(row);
  }

  async setReturnCondition(returnItemId: number, condition: ProductCondition): Promise<void> {
    await delay();
    const item = this.db.returnItems.find((i) => i.returnItemId === returnItemId);
    if (!item) fail(`Return item ${returnItemId} not found`);
    const row = this.salesReturn(item.returnId);
    if (row.returnStatus !== 'Pending') {
      fail('Condition can only be set while the return is Pending');
    }
    item.productCondition = condition;
  }

  async reviewReturn(returnId: number, decision: 'Approved' | 'Rejected'): Promise<void> {
    await delay();
    const row = this.salesReturn(returnId);
    if (row.returnStatus !== 'Pending') {
      return fail(`Return ${returnId} has already been ${row.returnStatus}`);
    }
    const items = this.db.returnItems.filter((i) => i.returnId === returnId);
    if (decision === 'Approved') {
      if (!items.length) fail(`Return ${returnId} has no items`);
      if (items.some((i) => i.productCondition === null)) {
        fail(`Set the condition of every returned item before approving return ${returnId}`);
      }
    }
    for (const item of items) {
      const dispatchItem = this.db.dispatchItems.find((d) => d.dispatchItemId === item.dispatchItemId)!;
      const batch = this.db.batches.find((b) => b.batchId === dispatchItem.batchId)!;
      const restock =
        decision === 'Approved' &&
        item.productCondition === 'Resalable' &&
        dayjs(batch.expiryDate).isAfter(dayjs(today()), 'day');
      if (restock) {
        batch.availableQuantity += item.returnQuantity;
        item.restockStatus = 'Restocked';
      } else {
        item.restockStatus = 'Not Restocked';
      }
    }
    row.returnStatus = decision;
  }

  // ------------------------------------------------------------------ reports
  async listSalesLines(): Promise<SalesLine[]> {
    await delay();
    const allowed: OrderStatus[] = ['Confirmed', 'Partially Fulfilled', 'Completed'];
    const lines: SalesLine[] = [];
    for (const order of this.db.orders.filter((o) => allowed.includes(o.orderStatus))) {
      for (const line of this.orderItems(order.orderId)) {
        const product = this.product(line.productId);
        lines.push({
          orderId: order.orderId,
          orderDate: order.orderDate,
          customerId: order.customerId,
          customerName: this.customer(order.customerId).customerName,
          repId: order.repId,
          repName: this.rep(order.repId).repName,
          productId: line.productId,
          productName: product.productName,
          category: product.category,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.quantity * line.unitPrice,
        });
      }
    }
    return lines;
  }

  async salesByCustomer(): Promise<SalesByCustomer[]> {
    const lines = await this.listSalesLines();
    const map = new Map<number, SalesByCustomer>();
    for (const line of lines) {
      const row = map.get(line.customerId) ?? {
        customerId: line.customerId,
        customerName: line.customerName,
        orders: 0,
        totalSales: 0,
      };
      row.totalSales += line.lineTotal;
      map.set(line.customerId, row);
    }
    for (const order of this.db.orders) {
      const row = map.get(order.customerId);
      if (row) row.orders += 1;
    }
    return [...map.values()].sort((a, b) => b.totalSales - a.totalSales);
  }

  async salesByProduct(): Promise<SalesByProduct[]> {
    const lines = await this.listSalesLines();
    const map = new Map<number, SalesByProduct>();
    for (const line of lines) {
      const row = map.get(line.productId) ?? {
        productId: line.productId,
        productName: line.productName,
        category: line.category,
        unitsSold: 0,
        totalSales: 0,
      };
      row.unitsSold += line.quantity;
      row.totalSales += line.lineTotal;
      map.set(line.productId, row);
    }
    return [...map.values()].sort((a, b) => b.totalSales - a.totalSales);
  }

  async salesByRep(): Promise<SalesByRep[]> {
    const lines = await this.listSalesLines();
    const map = new Map<number, SalesByRep>();
    const ordersByRep = new Map<number, Set<number>>();
    for (const line of lines) {
      const row = map.get(line.repId) ?? {
        repId: line.repId,
        repName: line.repName,
        orders: 0,
        totalSales: 0,
      };
      row.totalSales += line.lineTotal;
      map.set(line.repId, row);
      const set = ordersByRep.get(line.repId) ?? new Set<number>();
      set.add(line.orderId);
      ordersByRep.set(line.repId, set);
    }
    for (const [repId, set] of ordersByRep) {
      const row = map.get(repId);
      if (row) row.orders = set.size;
    }
    return [...map.values()].sort((a, b) => b.totalSales - a.totalSales);
  }

  async dashboard(): Promise<DashboardStats> {
    await delay();
    const orderCount = (status: OrderStatus) => this.db.orders.filter((o) => o.orderStatus === status).length;
    const lowStock = await this.listLowStock();
    const nearExpiry = this.db.batches.filter((b) => {
      const days = dayjs(b.expiryDate).diff(dayjs(today()), 'day');
      return days > 0 && days <= LOW_STOCK_WINDOW_DAYS;
    }).length;
    const salesTotal = this.db.orders
      .filter((o) => ['Confirmed', 'Partially Fulfilled', 'Completed'].includes(o.orderStatus))
      .flatMap((o) => this.orderItems(o.orderId))
      .reduce((total, line) => total + line.quantity * line.unitPrice, 0);
    return {
      customers: this.db.customers.length,
      activeCustomers: this.db.customers.filter((c) => c.status === 'Active').length,
      products: this.db.products.length,
      warehouses: this.db.warehouses.length,
      lowStock: lowStock.length,
      pendingOrders: orderCount('Pending'),
      confirmedOrders: orderCount('Confirmed'),
      partialOrders: orderCount('Partially Fulfilled'),
      pendingReturns: this.db.returns.filter((r) => r.returnStatus === 'Pending').length,
      nearExpiryBatches: nearExpiry,
      salesTotal,
    };
  }
}
