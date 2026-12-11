import 'dotenv/config';
import express from 'express';
import pg from 'pg';

const { Pool } = pg;
pg.types.setTypeParser(1082, (value) => value); // Return PostgreSQL DATE as 'YYYY-MM-DD'
const pool = new Pool();
const app = express();
const port = Number(process.env.PORT ?? 3000);

app.use(express.json());

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const CUSTOMER_TYPES = [
  'Pharmacy',
  'Retailer',
  'Wholesaler',
  'Institutional',
  'Modern Trade',
  'E-commerce',
];
const CUSTOMER_STATUSES = ['Active', 'Inactive'];
const PRODUCT_CATEGORIES = ['Pharmaceutical', 'FMCG'];
const ORDER_STATUSES = [
  'Pending',
  'Confirmed',
  'Rejected',
  'Partially Fulfilled',
  'Completed',
  'Cancelled',
];
const DELIVERY_STATUSES = ['Pending', 'Out for Delivery', 'Delivered'];
const RETURN_STATUSES = ['Pending', 'Approved', 'Rejected'];
const PRODUCT_CONDITIONS = ['Resalable', 'Damaged', 'Expired'];

const CUSTOMER_COLUMNS = `
  customer_id AS "customerId",
  customer_name AS "customerName",
  customer_type AS "customerType",
  phone,
  address,
  status`;

const ORDER_SUMMARY_SELECT = `
  SELECT order_id AS "orderId",
         order_date AS "orderDate",
         order_status AS "orderStatus",
         rejection_reason AS "rejectionReason",
         customer_id AS "customerId",
         customer_name AS "customerName",
         rep_id AS "repId",
         rep_name AS "repName",
         warehouse_id AS "warehouseId",
         warehouse_name AS "warehouseName",
         item_count::int AS "itemCount",
         order_total::float8 AS "orderTotal",
         qty_ordered::int AS "qtyOrdered",
         qty_dispatched::int AS "qtyDispatched",
         qty_outstanding::int AS "qtyOutstanding"
  FROM v_order_summary`;

function route(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function bodyObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'A JSON object is required');
  }
  return body;
}

function requiredString(value, field) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, `${field} is required`);
  }
  return value.trim();
}

function enumValue(value, allowed, field) {
  if (!allowed.includes(value)) {
    throw new HttpError(400, `Invalid ${field}`);
  }
  return value;
}

function positiveInt(value, field) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new HttpError(400, `${field} must be a positive integer`);
  }
  return parsed;
}

function optionalQueryInt(value, field) {
  if (value === undefined || value === '') return undefined;
  return positiveInt(value, field);
}

function nonnegativeInt(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new HttpError(400, `${field} must be a non-negative integer`);
  }
  return value;
}

function positiveNumber(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new HttpError(400, `${field} must be a positive number`);
  }
  return value;
}

function isoDate(value, field) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  ) {
    throw new HttpError(400, `${field} must be a valid YYYY-MM-DD date`);
  }
  return value;
}

function customerInput(body) {
  const input = bodyObject(body);
  return {
    customerName: requiredString(input.customerName, 'Customer name'),
    customerType: enumValue(input.customerType, CUSTOMER_TYPES, 'customer type'),
    phone: requiredString(input.phone, 'Phone'),
    address: requiredString(input.address, 'Address'),
    status: enumValue(input.status, CUSTOMER_STATUSES, 'customer status'),
  };
}

function repInput(body) {
  const input = bodyObject(body);
  return {
    repName: requiredString(input.repName, 'Representative name'),
    phone: requiredString(input.phone, 'Phone'),
    email: requiredString(input.email, 'Email'),
  };
}

function productInput(body) {
  const input = bodyObject(body);
  return {
    productName: requiredString(input.productName, 'Product name'),
    category: enumValue(input.category, PRODUCT_CATEGORIES, 'product category'),
    unitPrice: positiveNumber(input.unitPrice, 'Unit price'),
    reorderLevel: nonnegativeInt(input.reorderLevel, 'Reorder level'),
  };
}

function warehouseInput(body) {
  const input = bodyObject(body);
  return {
    warehouseName: requiredString(input.warehouseName, 'Warehouse name'),
    location: requiredString(input.location, 'Location'),
  };
}

function inputItems(value, mapper, field = 'items') {
  if (!Array.isArray(value) || value.length === 0) {
    throw new HttpError(400, `${field} must contain at least one item`);
  }
  return value.map((item, index) => mapper(bodyObject(item), index));
}

function procedureId(result, column, label) {
  const id = Number(result.rows[0]?.[column]);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new Error(`${label} procedure did not return an ID`);
  }
  return id;
}

async function withTransaction(work) {
  const client = await pool.connect();
  let started = false;
  try {
    await client.query('BEGIN');
    started = true;
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    if (started) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Database rollback failed:', rollbackError);
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

function databaseErrorStatus(error) {
  if (error instanceof HttpError) return error.status;
  const code = typeof error?.code === 'string' ? error.code : '';
  if (code === '23505') return 409;
  if (code === 'P0001' || code.startsWith('22') || code.startsWith('23')) return 400;
  return 500;
}

app.get('/api/health', route(async (_req, res) => {
  const result = await pool.query(
    'SELECT current_database() AS database_name, current_user AS db_user'
  );
  res.json({ ok: true, ...result.rows[0] });
}));

// Customers
app.get('/api/customers', route(async (_req, res) => {
  const result = await pool.query(`
    SELECT ${CUSTOMER_COLUMNS}
    FROM customer
    ORDER BY customer_id
  `);
  res.json(result.rows);
}));

app.post('/api/customers', route(async (req, res) => {
  const input = customerInput(req.body);
  const result = await pool.query(
    `INSERT INTO customer (customer_name, customer_type, phone, address, status)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${CUSTOMER_COLUMNS}`,
    [input.customerName, input.customerType, input.phone, input.address, input.status]
  );
  res.status(201).json(result.rows[0]);
}));

app.patch('/api/customers/:id', route(async (req, res) => {
  const customerId = positiveInt(req.params.id, 'Customer ID');
  const input = customerInput(req.body);

  const customer = await withTransaction(async (client) => {
    const current = await client.query(
      'SELECT status FROM customer WHERE customer_id = $1 FOR UPDATE',
      [customerId]
    );
    if (current.rowCount === 0) {
      throw new HttpError(404, `Customer ${customerId} not found`);
    }

    await client.query(
      `UPDATE customer
       SET customer_name = $1, customer_type = $2, phone = $3, address = $4
       WHERE customer_id = $5`,
      [input.customerName, input.customerType, input.phone, input.address, customerId]
    );
    if (current.rows[0].status !== input.status) {
      await client.query('CALL sp_set_customer_status($1, $2)', [customerId, input.status]);
    }

    const updated = await client.query(
      `SELECT ${CUSTOMER_COLUMNS} FROM customer WHERE customer_id = $1`,
      [customerId]
    );
    return updated.rows[0];
  });
  res.json(customer);
}));

app.post('/api/customers/:id/status', route(async (req, res) => {
  const customerId = positiveInt(req.params.id, 'Customer ID');
  const { status } = bodyObject(req.body);
  enumValue(status, CUSTOMER_STATUSES, 'customer status');

  await pool.query('CALL sp_set_customer_status($1, $2)', [customerId, status]);
  const result = await pool.query(
    `SELECT ${CUSTOMER_COLUMNS} FROM customer WHERE customer_id = $1`,
    [customerId]
  );
  res.json(result.rows[0]);
}));

// Sales representatives
app.get('/api/reps', route(async (_req, res) => {
  const result = await pool.query(`
    SELECT rep_id AS "repId", rep_name AS "repName", phone, email
    FROM sales_representative
    ORDER BY rep_id
  `);
  res.json(result.rows);
}));

app.post('/api/reps', route(async (req, res) => {
  const input = repInput(req.body);
  const result = await pool.query(
    `INSERT INTO sales_representative (rep_name, phone, email)
     VALUES ($1, $2, $3)
     RETURNING rep_id AS "repId", rep_name AS "repName", phone, email`,
    [input.repName, input.phone, input.email]
  );
  res.status(201).json(result.rows[0]);
}));

app.patch('/api/reps/:id', route(async (req, res) => {
  const repId = positiveInt(req.params.id, 'Representative ID');
  const input = repInput(req.body);
  const result = await pool.query(
    `UPDATE sales_representative
     SET rep_name = $1, phone = $2, email = $3
     WHERE rep_id = $4
     RETURNING rep_id AS "repId", rep_name AS "repName", phone, email`,
    [input.repName, input.phone, input.email, repId]
  );
  if (result.rowCount === 0) throw new HttpError(404, `Representative ${repId} not found`);
  res.json(result.rows[0]);
}));

// Customer assignments
app.get('/api/assignments', route(async (req, res) => {
  const customerId = optionalQueryInt(req.query.customerId, 'Customer ID');
  const result = await pool.query(
    `SELECT assignment_id AS "assignmentId",
            customer_id AS "customerId",
            rep_id AS "repId",
            start_date AS "startDate",
            end_date AS "endDate"
     FROM customer_assignment
     WHERE ($1::int IS NULL OR customer_id = $1)
     ORDER BY assignment_id DESC`,
    [customerId ?? null]
  );
  res.json(result.rows);
}));

app.post('/api/assignments', route(async (req, res) => {
  const input = bodyObject(req.body);
  const customerId = positiveInt(input.customerId, 'Customer ID');
  const repId = positiveInt(input.repId, 'Representative ID');

  let startDate;
  if (input.startDate !== undefined) startDate = isoDate(input.startDate, 'Start date');
  if (startDate === undefined) {
    await pool.query('CALL sp_assign_customer($1, $2)', [customerId, repId]);
  } else {
    await pool.query('CALL sp_assign_customer($1, $2, $3::date)', [
      customerId,
      repId,
      startDate,
    ]);
  }

  const result = await pool.query(
    `SELECT assignment_id AS "assignmentId",
            customer_id AS "customerId",
            rep_id AS "repId",
            start_date AS "startDate",
            end_date AS "endDate"
     FROM customer_assignment
     WHERE customer_id = $1 AND rep_id = $2
     ORDER BY assignment_id DESC
     LIMIT 1`,
    [customerId, repId]
  );
  res.status(201).json(result.rows[0]);
}));

// Products, warehouses, batches, and stock
app.get('/api/products', route(async (_req, res) => {
  const result = await pool.query(`
    SELECT product_id AS "productId",
           product_name AS "productName",
           category,
           unit_price::float8 AS "unitPrice",
           reorder_level AS "reorderLevel"
    FROM product
    ORDER BY product_id
  `);
  res.json(result.rows);
}));

app.post('/api/products', route(async (req, res) => {
  const input = productInput(req.body);
  const result = await pool.query(
    `INSERT INTO product (product_name, category, unit_price, reorder_level)
     VALUES ($1, $2, $3, $4)
     RETURNING product_id AS "productId",
               product_name AS "productName",
               category,
               unit_price::float8 AS "unitPrice",
               reorder_level AS "reorderLevel"`,
    [input.productName, input.category, input.unitPrice, input.reorderLevel]
  );
  res.status(201).json(result.rows[0]);
}));

app.patch('/api/products/:id', route(async (req, res) => {
  const productId = positiveInt(req.params.id, 'Product ID');
  const input = productInput(req.body);
  const result = await pool.query(
    `UPDATE product
     SET product_name = $1, category = $2, unit_price = $3, reorder_level = $4
     WHERE product_id = $5
     RETURNING product_id AS "productId",
               product_name AS "productName",
               category,
               unit_price::float8 AS "unitPrice",
               reorder_level AS "reorderLevel"`,
    [input.productName, input.category, input.unitPrice, input.reorderLevel, productId]
  );
  if (result.rowCount === 0) throw new HttpError(404, `Product ${productId} not found`);
  res.json(result.rows[0]);
}));

app.get('/api/warehouses', route(async (_req, res) => {
  const result = await pool.query(`
    SELECT warehouse_id AS "warehouseId",
           warehouse_name AS "warehouseName",
           location
    FROM warehouse
    ORDER BY warehouse_id
  `);
  res.json(result.rows);
}));

app.post('/api/warehouses', route(async (req, res) => {
  const input = warehouseInput(req.body);
  const result = await pool.query(
    `INSERT INTO warehouse (warehouse_name, location)
     VALUES ($1, $2)
     RETURNING warehouse_id AS "warehouseId",
               warehouse_name AS "warehouseName",
               location`,
    [input.warehouseName, input.location]
  );
  res.status(201).json(result.rows[0]);
}));

app.get('/api/batches', route(async (req, res) => {
  const productId = optionalQueryInt(req.query.productId, 'Product ID');
  const warehouseId = optionalQueryInt(req.query.warehouseId, 'Warehouse ID');
  const conditions = [];
  const values = [];

  if (productId !== undefined) {
    values.push(productId);
    conditions.push(`product_id = $${values.length}`);
  }
  if (warehouseId !== undefined) {
    values.push(warehouseId);
    conditions.push(`warehouse_id = $${values.length}`);
  }

  const result = await pool.query(
    `SELECT batch_id AS "batchId",
            product_id AS "productId",
            warehouse_id AS "warehouseId",
            batch_number AS "batchNumber",
            expiry_date AS "expiryDate",
            available_quantity AS "availableQuantity"
     FROM inventory_batch
     ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
     ORDER BY batch_id`,
    values
  );
  res.json(result.rows);
}));

app.get('/api/stock-check', route(async (req, res) => {
  const productId = positiveInt(req.query.productId, 'Product ID');
  const warehouseId = positiveInt(req.query.warehouseId, 'Warehouse ID');
  const result = await pool.query(
    'SELECT fn_available_stock($1, $2)::int AS stock',
    [productId, warehouseId]
  );
  res.json(result.rows[0].stock);
}));

// Orders
app.get('/api/orders', route(async (req, res) => {
  const status = req.query.status === undefined
    ? undefined
    : enumValue(req.query.status, ORDER_STATUSES, 'order status');
  const customerId = optionalQueryInt(req.query.customerId, 'Customer ID');
  const repId = optionalQueryInt(req.query.repId, 'Representative ID');
  const conditions = [];
  const values = [];

  if (status !== undefined) {
    values.push(status);
    conditions.push(`order_status = $${values.length}`);
  }
  if (customerId !== undefined) {
    values.push(customerId);
    conditions.push(`customer_id = $${values.length}`);
  }
  if (repId !== undefined) {
    values.push(repId);
    conditions.push(`rep_id = $${values.length}`);
  }

  const result = await pool.query(
    `${ORDER_SUMMARY_SELECT}
     ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
     ORDER BY order_date DESC, order_id DESC`,
    values
  );
  res.json(result.rows);
}));

app.get('/api/orders/:id', route(async (req, res) => {
  const orderId = positiveInt(req.params.id, 'Order ID');
  const summaryResult = await pool.query(
    `${ORDER_SUMMARY_SELECT} WHERE order_id = $1`,
    [orderId]
  );
  if (summaryResult.rowCount === 0) throw new HttpError(404, `Order ${orderId} not found`);

  const itemsResult = await pool.query(
    `SELECT order_item_id AS "orderItemId",
            order_id AS "orderId",
            product_id AS "productId",
            product_name AS "productName",
            category,
            quantity,
            unit_price::float8 AS "unitPrice",
            line_total::float8 AS "lineTotal",
            qty_dispatched AS "qtyDispatched",
            qty_outstanding AS "qtyOutstanding"
     FROM v_order_item_detail
     WHERE order_id = $1
     ORDER BY order_item_id`,
    [orderId]
  );
  res.json({ summary: summaryResult.rows[0], items: itemsResult.rows });
}));

app.post('/api/orders', route(async (req, res) => {
  const input = bodyObject(req.body);
  const customerId = positiveInt(input.customerId, 'Customer ID');
  const repId = positiveInt(input.repId, 'Representative ID');
  const warehouseId = positiveInt(input.warehouseId, 'Warehouse ID');
  const items = inputItems(input.items, (item) => ({
    product_id: positiveInt(item.productId, 'Product ID'),
    quantity: positiveInt(item.quantity, 'Quantity'),
  }));
  const result = await pool.query(
    'CALL sp_create_order($1, $2, $3, $4::jsonb, NULL)',
    [customerId, repId, warehouseId, JSON.stringify(items)]
  );
  const orderId = procedureId(result, 'p_order_id', 'Create order');
  const order = await pool.query(
    `SELECT order_id AS "orderId",
            customer_id AS "customerId",
            rep_id AS "repId",
            warehouse_id AS "warehouseId",
            order_date AS "orderDate",
            order_status AS "orderStatus",
            rejection_reason AS "rejectionReason"
     FROM sales_order
     WHERE order_id = $1`,
    [orderId]
  );
  res.status(201).json(order.rows[0]);
}));

app.post('/api/orders/:id/confirm', route(async (req, res) => {
  const orderId = positiveInt(req.params.id, 'Order ID');
  await pool.query('CALL sp_confirm_order($1)', [orderId]);
  res.status(204).end();
}));

app.post('/api/orders/:id/reject', route(async (req, res) => {
  const orderId = positiveInt(req.params.id, 'Order ID');
  const { reason } = bodyObject(req.body);
  await pool.query('CALL sp_reject_order($1, $2)', [
    orderId,
    requiredString(reason, 'Rejection reason'),
  ]);
  res.status(204).end();
}));

app.post('/api/orders/:id/cancel', route(async (req, res) => {
  const orderId = positiveInt(req.params.id, 'Order ID');
  await pool.query('CALL sp_cancel_order($1)', [orderId]);
  res.status(204).end();
}));

// Dispatches
const DISPATCH_DETAIL_SQL = `
  SELECT d.dispatch_id AS "dispatchId",
         d.order_id AS "orderId",
         d.dispatch_date AS "dispatchDate",
         d.delivery_person AS "deliveryPerson",
         d.delivery_status AS "deliveryStatus",
         c.customer_name AS "customerName",
         so.order_status AS "orderStatus",
         di.dispatch_item_id AS "dispatchItemId",
         di.order_item_id AS "orderItemId",
         di.batch_id AS "batchId",
         di.quantity_dispatched AS "quantityDispatched",
         oi.product_id AS "productId",
         p.product_name AS "productName",
         ib.batch_number AS "batchNumber"
  FROM dispatch d
  JOIN sales_order so ON so.order_id = d.order_id
  JOIN customer c ON c.customer_id = so.customer_id
  LEFT JOIN dispatch_item di ON di.dispatch_id = d.dispatch_id
  LEFT JOIN order_item oi ON oi.order_item_id = di.order_item_id
  LEFT JOIN product p ON p.product_id = oi.product_id
  LEFT JOIN inventory_batch ib ON ib.batch_id = di.batch_id
  WHERE ($1::int IS NULL OR d.order_id = $1)
    AND ($2::int IS NULL OR d.dispatch_id = $2)
  ORDER BY d.dispatch_id DESC, di.dispatch_item_id`;

function groupDispatchRows(rows) {
  const dispatches = new Map();
  for (const row of rows) {
    let dispatch = dispatches.get(row.dispatchId);
    if (!dispatch) {
      dispatch = {
        dispatchId: row.dispatchId,
        orderId: row.orderId,
        dispatchDate: row.dispatchDate,
        deliveryPerson: row.deliveryPerson,
        deliveryStatus: row.deliveryStatus,
        customerName: row.customerName,
        orderStatus: row.orderStatus,
        items: [],
      };
      dispatches.set(row.dispatchId, dispatch);
    }
    if (row.dispatchItemId !== null) {
      dispatch.items.push({
        dispatchItemId: row.dispatchItemId,
        dispatchId: row.dispatchId,
        orderItemId: row.orderItemId,
        batchId: row.batchId,
        quantityDispatched: row.quantityDispatched,
        productId: row.productId,
        productName: row.productName,
        batchNumber: row.batchNumber,
      });
    }
  }
  return [...dispatches.values()];
}

async function getDispatchDetails(orderId, dispatchId) {
  const result = await pool.query(DISPATCH_DETAIL_SQL, [orderId ?? null, dispatchId ?? null]);
  return groupDispatchRows(result.rows);
}

app.get('/api/dispatches', route(async (req, res) => {
  const orderId = optionalQueryInt(req.query.orderId, 'Order ID');
  res.json(await getDispatchDetails(orderId));
}));

app.get('/api/dispatches/:id', route(async (req, res) => {
  const dispatchId = positiveInt(req.params.id, 'Dispatch ID');
  const dispatches = await getDispatchDetails(undefined, dispatchId);
  if (dispatches.length === 0) throw new HttpError(404, `Dispatch ${dispatchId} not found`);
  res.json(dispatches[0]);
}));

app.post('/api/dispatches', route(async (req, res) => {
  const input = bodyObject(req.body);
  const orderId = positiveInt(input.orderId, 'Order ID');
  const deliveryPerson = requiredString(input.deliveryPerson, 'Delivery person');
  const items = inputItems(input.items, (item) => ({
    order_item_id: positiveInt(item.orderItemId, 'Order item ID'),
    batch_id: positiveInt(item.batchId, 'Batch ID'),
    quantity: positiveInt(item.quantity, 'Quantity'),
  }));
  const result = await pool.query(
    'CALL sp_create_dispatch($1, $2, $3::jsonb, NULL)',
    [orderId, deliveryPerson, JSON.stringify(items)]
  );
  const dispatchId = procedureId(result, 'p_dispatch_id', 'Create dispatch');
  const dispatch = await pool.query(
    `SELECT dispatch_id AS "dispatchId",
            order_id AS "orderId",
            dispatch_date AS "dispatchDate",
            delivery_person AS "deliveryPerson",
            delivery_status AS "deliveryStatus"
     FROM dispatch
     WHERE dispatch_id = $1`,
    [dispatchId]
  );
  res.status(201).json(dispatch.rows[0]);
}));

app.patch('/api/dispatches/:id/status', route(async (req, res) => {
  const dispatchId = positiveInt(req.params.id, 'Dispatch ID');
  const { status } = bodyObject(req.body);
  enumValue(status, DELIVERY_STATUSES, 'delivery status');
  await pool.query('CALL sp_update_delivery_status($1, $2)', [dispatchId, status]);
  res.status(204).end();
}));

// Returns. Keep /returnable before /:id so Express doesn't treat it as an ID.
app.get('/api/returns', route(async (req, res) => {
  const status = req.query.status === undefined
    ? undefined
    : enumValue(req.query.status, RETURN_STATUSES, 'return status');
  const result = await pool.query(
    `SELECT return_id AS "returnId",
            return_date AS "returnDate",
            return_status AS "returnStatus",
            order_id AS "orderId",
            customer_name AS "customerName",
            item_lines::int AS "itemLines",
            qty_returned::int AS "qtyReturned",
            qty_restocked::int AS "qtyRestocked"
     FROM v_return_summary
     WHERE ($1::varchar IS NULL OR return_status = $1)
     ORDER BY return_id DESC`,
    [status ?? null]
  );
  res.json(result.rows);
}));

app.get('/api/returns/returnable', route(async (req, res) => {
  const orderId = positiveInt(req.query.orderId, 'Order ID');
  const order = await pool.query('SELECT 1 FROM sales_order WHERE order_id = $1', [orderId]);
  if (order.rowCount === 0) throw new HttpError(404, `Order ${orderId} not found`);

  const result = await pool.query(
    `SELECT di.dispatch_item_id AS "dispatchItemId",
            di.dispatch_id AS "dispatchId",
            di.order_item_id AS "orderItemId",
            oi.product_id AS "productId",
            p.product_name AS "productName",
            ib.batch_number AS "batchNumber",
            di.quantity_dispatched AS "quantityDispatched",
            (di.quantity_dispatched - fn_qty_returnable(di.dispatch_item_id))::int AS "qtyReturned",
            fn_qty_returnable(di.dispatch_item_id)::int AS "returnable"
     FROM dispatch_item di
     JOIN dispatch d ON d.dispatch_id = di.dispatch_id
     JOIN order_item oi ON oi.order_item_id = di.order_item_id
     JOIN product p ON p.product_id = oi.product_id
     JOIN inventory_batch ib ON ib.batch_id = di.batch_id
     WHERE d.order_id = $1
     ORDER BY di.dispatch_item_id`,
    [orderId]
  );
  res.json(result.rows);
}));

app.get('/api/returns/:id', route(async (req, res) => {
  const returnId = positiveInt(req.params.id, 'Return ID');
  const summary = await pool.query(
    `SELECT return_id AS "returnId",
            return_date AS "returnDate",
            return_status AS "returnStatus",
            order_id AS "orderId",
            customer_name AS "customerName",
            item_lines::int AS "itemLines",
            qty_returned::int AS "qtyReturned",
            qty_restocked::int AS "qtyRestocked"
     FROM v_return_summary
     WHERE return_id = $1`,
    [returnId]
  );
  if (summary.rowCount === 0) throw new HttpError(404, `Return ${returnId} not found`);

  const items = await pool.query(
    `SELECT ri.return_item_id AS "returnItemId",
            ri.return_id AS "returnId",
            ri.dispatch_item_id AS "dispatchItemId",
            ri.return_quantity AS "returnQuantity",
            ri.return_reason AS "returnReason",
            ri.product_condition AS "productCondition",
            ri.restock_status AS "restockStatus",
            d.dispatch_id AS "dispatchId",
            d.order_id AS "orderId",
            oi.product_id AS "productId",
            p.product_name AS "productName",
            ib.batch_number AS "batchNumber",
            di.quantity_dispatched AS "quantityDispatched",
            fn_qty_returnable(di.dispatch_item_id)::int AS "returnable"
     FROM return_item ri
     JOIN dispatch_item di ON di.dispatch_item_id = ri.dispatch_item_id
     JOIN dispatch d ON d.dispatch_id = di.dispatch_id
     JOIN order_item oi ON oi.order_item_id = di.order_item_id
     JOIN product p ON p.product_id = oi.product_id
     JOIN inventory_batch ib ON ib.batch_id = di.batch_id
     WHERE ri.return_id = $1
     ORDER BY ri.return_item_id`,
    [returnId]
  );
  res.json({ summary: summary.rows[0], items: items.rows });
}));

app.post('/api/returns', route(async (req, res) => {
  const input = bodyObject(req.body);
  const orderId = positiveInt(input.orderId, 'Order ID');
  const items = inputItems(input.items, (item) => ({
    dispatch_item_id: positiveInt(item.dispatchItemId, 'Dispatch item ID'),
    quantity: positiveInt(item.quantity, 'Quantity'),
    reason: requiredString(item.reason, 'Return reason'),
  }));
  const result = await pool.query(
    'CALL sp_create_return($1, $2::jsonb, NULL)',
    [orderId, JSON.stringify(items)]
  );
  const returnId = procedureId(result, 'p_return_id', 'Create return');
  const salesReturn = await pool.query(
    `SELECT return_id AS "returnId",
            order_id AS "orderId",
            return_date AS "returnDate",
            return_status AS "returnStatus"
     FROM sales_return
     WHERE return_id = $1`,
    [returnId]
  );
  res.status(201).json(salesReturn.rows[0]);
}));

app.patch('/api/return-items/:id/condition', route(async (req, res) => {
  const returnItemId = positiveInt(req.params.id, 'Return item ID');
  const { condition } = bodyObject(req.body);
  enumValue(condition, PRODUCT_CONDITIONS, 'product condition');
  await pool.query('CALL sp_set_return_condition($1, $2)', [returnItemId, condition]);
  res.status(204).end();
}));

app.post('/api/returns/:id/review', route(async (req, res) => {
  const returnId = positiveInt(req.params.id, 'Return ID');
  const { decision } = bodyObject(req.body);
  enumValue(decision, ['Approved', 'Rejected'], 'review decision');
  await pool.query('CALL sp_review_return($1, $2)', [returnId, decision]);
  res.status(204).end();
}));

// Reports
app.get('/api/reports/sales', route(async (req, res) => {
  const reportBy = req.query.by;
  const reports = {
    customer: `
      SELECT customer_id AS "customerId",
             customer_name AS "customerName",
             orders::int AS orders,
             total_sales::float8 AS "totalSales"
      FROM v_sales_by_customer
      ORDER BY total_sales DESC`,
    product: `
      SELECT product_id AS "productId",
             product_name AS "productName",
             category,
             units_sold::int AS "unitsSold",
             total_sales::float8 AS "totalSales"
      FROM v_sales_by_product
      ORDER BY total_sales DESC`,
    rep: `
      SELECT rep_id AS "repId",
             rep_name AS "repName",
             orders::int AS orders,
             total_sales::float8 AS "totalSales"
      FROM v_sales_by_rep
      ORDER BY total_sales DESC`,
  };
  if (typeof reportBy !== 'string' || !Object.hasOwn(reports, reportBy)) {
    throw new HttpError(400, 'Query parameter "by" must be customer, product, or rep');
  }
  res.json((await pool.query(reports[reportBy])).rows);
}));

app.get('/api/reports/sales-lines', route(async (_req, res) => {
  const result = await pool.query(`
    SELECT order_id AS "orderId",
           order_date AS "orderDate",
           customer_id AS "customerId",
           customer_name AS "customerName",
           rep_id AS "repId",
           rep_name AS "repName",
           product_id AS "productId",
           product_name AS "productName",
           category,
           quantity,
           unit_price::float8 AS "unitPrice",
           line_total::float8 AS "lineTotal"
    FROM v_sales_lines
    ORDER BY order_date DESC, order_id DESC, product_id
  `);
  res.json(result.rows);
}));

app.get('/api/reports/inventory', route(async (_req, res) => {
  const result = await pool.query(`
    SELECT warehouse_id AS "warehouseId",
           warehouse_name AS "warehouseName",
           product_id AS "productId",
           product_name AS "productName",
           category,
           total_quantity::int AS "totalQuantity",
           saleable_quantity::int AS "saleableQuantity"
    FROM v_inventory_by_warehouse
    ORDER BY warehouse_name, product_name
  `);
  res.json(result.rows);
}));

app.get('/api/reports/low-stock', route(async (_req, res) => {
  const result = await pool.query(`
    SELECT product_id AS "productId",
           product_name AS "productName",
           category,
           reorder_level AS "reorderLevel",
           saleable_quantity::int AS "saleableQuantity"
    FROM v_low_stock
    ORDER BY product_name
  `);
  res.json(result.rows);
}));

app.get('/api/reports/batches', route(async (_req, res) => {
  const result = await pool.query(`
    SELECT batch_id AS "batchId",
           batch_number AS "batchNumber",
           product_id AS "productId",
           product_name AS "productName",
           warehouse_id AS "warehouseId",
           warehouse_name AS "warehouseName",
           expiry_date AS "expiryDate",
           available_quantity AS "availableQuantity",
           days_to_expiry AS "daysToExpiry",
           expiry_status AS "expiryStatus"
    FROM v_batch_expiry
    ORDER BY expiry_date, batch_id
  `);
  res.json(result.rows);
}));

app.get('/api/dashboard', route(async (_req, res) => {
  const result = await pool.query(`
    SELECT
      (SELECT COUNT(*) FROM customer)::int AS customers,
      (SELECT COUNT(*) FROM customer WHERE status = 'Active')::int AS "activeCustomers",
      (SELECT COUNT(*) FROM product)::int AS products,
      (SELECT COUNT(*) FROM warehouse)::int AS warehouses,
      (SELECT COUNT(*) FROM v_low_stock)::int AS "lowStock",
      (SELECT COUNT(*) FROM sales_order WHERE order_status = 'Pending')::int AS "pendingOrders",
      (SELECT COUNT(*) FROM sales_order WHERE order_status = 'Confirmed')::int AS "confirmedOrders",
      (SELECT COUNT(*) FROM sales_order WHERE order_status = 'Partially Fulfilled')::int AS "partialOrders",
      (SELECT COUNT(*) FROM sales_return WHERE return_status = 'Pending')::int AS "pendingReturns",
      (SELECT COUNT(*) FROM v_batch_expiry WHERE expiry_status = 'Near Expiry')::int AS "nearExpiryBatches",
      COALESCE((SELECT SUM(line_total) FROM v_sales_lines), 0)::float8 AS "salesTotal"
  `);
  res.json(result.rows[0]);
}));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = databaseErrorStatus(error);
  const message = error instanceof Error ? error.message : String(error);
  if (status >= 500) {
    console.error(`${req.method} ${req.originalUrl} failed:`, error);
  } else {
    console.warn(`${req.method} ${req.originalUrl} -> ${status}: ${message}`);
  }
  res.status(status).json({ message });
});

app.listen(port, () => {
  console.log(`Backend listening on http://localhost:${port}`);
});