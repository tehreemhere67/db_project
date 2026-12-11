import 'dotenv/config';
import express from 'express';
import pg from 'pg';

const { Pool } = pg;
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
  console.error(`${req.method} ${req.originalUrl} failed:`, error);
  const status = databaseErrorStatus(error);
  const message = error instanceof Error ? error.message : String(error);
  res.status(status).json({ message });
});

app.listen(port, () => {
  console.log(`Backend listening on http://localhost:${port}`);
});

