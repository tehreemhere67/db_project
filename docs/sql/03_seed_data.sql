-- =====================================================================
-- CS 341 Database Systems - Sales and Distribution Order Management System
-- File 3 of 3: SAMPLE / SEED DATA (PostgreSQL 14+)
-- Run AFTER 01_schema_dbdesigner.sql and 02_constraints_triggers_procedures.sql.
-- Safe to re-run: resets all tables and replays transactions via stored procedures.
-- =====================================================================

BEGIN;

TRUNCATE TABLE
  return_item,
  sales_return,
  dispatch_item,
  dispatch,
  order_item,
  sales_order,
  inventory_batch,
  warehouse,
  product,
  customer_assignment,
  customer,
  sales_representative
RESTART IDENTITY CASCADE;

-- 1. Warehouses (IDs 1..2)
INSERT INTO warehouse (warehouse_name, location) VALUES
  ('Karachi Central', 'SITE Area, Karachi'),
  ('Lahore Depot',    'Gulberg III, Lahore');

-- 2. Sales Representatives (IDs 1..3)
INSERT INTO sales_representative (rep_name, phone, email) VALUES
  ('Ayesha Khan', '0300-1234567', 'ayesha.khan@dist.pk'),
  ('Bilal Ahmed', '0301-7654321', 'bilal.ahmed@dist.pk'),
  ('Sana Malik',  '0302-5550101', 'sana.malik@dist.pk');

-- 3. Customers (IDs 1..7, covering all 6 customer types + 1 Inactive customer)
INSERT INTO customer (customer_name, customer_type, phone, address, status) VALUES
  ('Al-Shifa Medical Store', 'Pharmacy',      '0321-1112233', 'Block 6, Gulshan-e-Iqbal, Karachi', 'Active'),
  ('Metro Mart',             'Retailer',      '0333-4455667', 'Tariq Road, Karachi',               'Active'),
  ('Qureshi Traders',        'Wholesaler',    '0345-7788990', 'Jodia Bazar, Karachi',              'Active'),
  ('City Care Hospital',     'Institutional', '042-35771234', 'Jail Road, Lahore',                 'Active'),
  ('Hyperstar Express',      'Modern Trade',  '042-35880011', 'MM Alam Road, Lahore',              'Active'),
  ('DawaBazaar Online',      'E-commerce',    '021-34567890', 'Clifton Block 2, Karachi',          'Inactive'),
  ('Noon Pharmacy',          'Pharmacy',      '0300-9988776', 'Bahria Town, Lahore',               'Active');

-- 4. Customer Assignments (uses sp_assign_customer + trigger T1 to close old assignment)
CALL sp_assign_customer(1, 1, CURRENT_DATE - 120);
CALL sp_assign_customer(2, 1, CURRENT_DATE - 300); -- closed automatically by the next call
CALL sp_assign_customer(2, 2, CURRENT_DATE - 90);
CALL sp_assign_customer(3, 1, CURRENT_DATE - 60);
CALL sp_assign_customer(4, 3, CURRENT_DATE - 45);
CALL sp_assign_customer(5, 2, CURRENT_DATE - 30);
CALL sp_assign_customer(7, 3, CURRENT_DATE - 20);
-- Historical closed assignment for inactive customer #6
INSERT INTO customer_assignment (customer_id, rep_id, start_date, end_date)
VALUES (6, 1, CURRENT_DATE - 200, CURRENT_DATE - 10);

-- 5. Products (IDs 1..6)
INSERT INTO product (product_name, category, unit_price, reorder_level) VALUES
  ('Paracetamol 500mg', 'Pharmaceutical', 120.00, 200),
  ('Amoxicillin 250mg', 'Pharmaceutical', 250.00, 150),
  ('Omeprazole 20mg',   'Pharmaceutical', 340.00, 100),
  ('Vitamin C 1000mg',  'Pharmaceutical', 180.00, 120),
  ('Soap Bar 100g',     'FMCG',            85.00, 300),
  ('Biscuit Pack 120g', 'FMCG',            60.00, 400);

-- 6. Inventory Batches (IDs 1..12; includes OK, Near Expiry <= 90 days, and Expired batches)
-- Note: Initial quantities for batches 1, 4, and 11 include stock that will be
-- deducted by the sample dispatches and restocked by the approved return below.
INSERT INTO inventory_batch (product_id, warehouse_id, batch_number, expiry_date, available_quantity) VALUES
  (1, 1, 'P1-2601', CURRENT_DATE + 365, 500), -- ends at 405 after dispatch (-100) & return (+5)
  (1, 1, 'P1-2512', CURRENT_DATE + 120, 180),
  (1, 2, 'P1-2602', CURRENT_DATE + 300, 240),
  (2, 1, 'P2-2509', CURRENT_DATE + 60,  120), -- Near Expiry; ends at 50 after dispatches (-40, -30)
  (2, 1, 'P2-2501', CURRENT_DATE - 5,    90), -- Expired
  (3, 1, 'P3-2601', CURRENT_DATE + 420,  60), -- Low stock (< 100)
  (4, 1, 'P4-2601', CURRENT_DATE + 200,  45),
  (4, 2, 'P4-2602', CURRENT_DATE + 250,  80),
  (5, 1, 'P5-2601', CURRENT_DATE + 500, 900),
  (5, 2, 'P5-2602', CURRENT_DATE + 480, 300),
  (6, 1, 'P6-2601', CURRENT_DATE + 150, 250), -- ends at 190 after dispatch (-60) -> Low stock (< 400)
  (6, 2, 'P6-2602', CURRENT_DATE - 2,   100); -- Expired

-- 7. Orders, Dispatches, and Returns (replayed via stored procedures)
DO $$
DECLARE
  v_id INT;
BEGIN
  -- Order #1: Completed & Delivered (order_items 1, 2)
  CALL sp_create_order(1, 1, 1, '[{"product_id":1,"quantity":100},{"product_id":2,"quantity":40}]'::jsonb, v_id);
  UPDATE sales_order SET order_date = CURRENT_DATE - 40 WHERE order_id = v_id;
  CALL sp_confirm_order(v_id);
  CALL sp_create_dispatch(
    v_id,
    'Rider Imran',
    '[{"order_item_id":1,"batch_id":1,"quantity":100},{"order_item_id":2,"batch_id":4,"quantity":40}]'::jsonb,
    v_id
  );
  UPDATE dispatch SET dispatch_date = CURRENT_DATE - 38 WHERE dispatch_id = v_id;
  CALL sp_update_delivery_status(v_id, 'Out for Delivery');
  CALL sp_update_delivery_status(v_id, 'Delivered');

  -- Order #2: Rejected with reason (order_items 3, 4)
  CALL sp_create_order(2, 2, 1, '[{"product_id":5,"quantity":50},{"product_id":6,"quantity":100}]'::jsonb, v_id);
  UPDATE sales_order SET order_date = CURRENT_DATE - 30 WHERE order_id = v_id;
  CALL sp_reject_order(v_id, 'Credit limit exceeded');

  -- Order #3: Pending with sufficient stock (ready to test Confirm) (order_items 5, 6)
  CALL sp_create_order(3, 1, 1, '[{"product_id":1,"quantity":60},{"product_id":3,"quantity":20}]'::jsonb, v_id);
  UPDATE sales_order SET order_date = CURRENT_DATE - 3 WHERE order_id = v_id;

  -- Order #4: Confirmed (ready to test Dispatch in Fulfilment screen) (order_items 7, 8)
  CALL sp_create_order(4, 3, 2, '[{"product_id":4,"quantity":30},{"product_id":5,"quantity":40}]'::jsonb, v_id);
  UPDATE sales_order SET order_date = CURRENT_DATE - 2 WHERE order_id = v_id;
  CALL sp_confirm_order(v_id);

  -- Order #5: Partially Fulfilled & Out for Delivery (order_items 9, 10)
  CALL sp_create_order(5, 2, 1, '[{"product_id":2,"quantity":50},{"product_id":6,"quantity":120}]'::jsonb, v_id);
  UPDATE sales_order SET order_date = CURRENT_DATE - 6 WHERE order_id = v_id;
  CALL sp_confirm_order(v_id);
  CALL sp_create_dispatch(
    v_id,
    'Rider Waqas',
    '[{"order_item_id":9,"batch_id":4,"quantity":30},{"order_item_id":10,"batch_id":11,"quantity":60}]'::jsonb,
    v_id
  );
  UPDATE dispatch SET dispatch_date = CURRENT_DATE - 4 WHERE dispatch_id = v_id;
  CALL sp_update_delivery_status(v_id, 'Out for Delivery');

  -- Order #6: Cancelled (order_item 11)
  CALL sp_create_order(1, 1, 1, '[{"product_id":1,"quantity":10}]'::jsonb, v_id);
  UPDATE sales_order SET order_date = CURRENT_DATE - 10 WHERE order_id = v_id;
  CALL sp_cancel_order(v_id);

  -- Order #7: Pending with SHORT stock (Omeprazole in Lahore Depot = 0; tests T4 rejection) (order_items 12, 13)
  CALL sp_create_order(7, 3, 2, '[{"product_id":3,"quantity":10},{"product_id":4,"quantity":5}]'::jsonb, v_id);
  UPDATE sales_order SET order_date = CURRENT_DATE - 1 WHERE order_id = v_id;

  -- Order #8: Pending (ready to test Reject or Cancel) (order_item 14)
  CALL sp_create_order(2, 2, 1, '[{"product_id":5,"quantity":25}]'::jsonb, v_id);
  UPDATE sales_order SET order_date = CURRENT_DATE - 1 WHERE order_id = v_id;

  -- Return #1: Pending on Order #5 (awaiting condition inspection & approval in UI) (return_items 1, 2)
  CALL sp_create_return(
    5,
    '[{"dispatch_item_id":3,"quantity":10,"reason":"Damaged in transit"},{"dispatch_item_id":4,"quantity":20,"reason":"Near expiry on arrival"}]'::jsonb,
    v_id
  );
  UPDATE sales_return SET return_date = CURRENT_DATE - 2 WHERE return_id = v_id;

  -- Return #2: Approved & Restocked on Order #1 (adds 5 units back to Batch #1 via T12) (return_item 3)
  CALL sp_create_return(
    1,
    '[{"dispatch_item_id":1,"quantity":5,"reason":"Customer refused delivery"}]'::jsonb,
    v_id
  );
  UPDATE sales_return SET return_date = CURRENT_DATE - 20 WHERE return_id = v_id;
  CALL sp_set_return_condition(3, 'Resalable');
  CALL sp_review_return(v_id, 'Approved');

  -- Return #3: Rejected on Order #5 (no inventory change via T12) (return_item 4)
  CALL sp_create_return(
    5,
    '[{"dispatch_item_id":3,"quantity":5,"reason":"Not our product"}]'::jsonb,
    v_id
  );
  UPDATE sales_return SET return_date = CURRENT_DATE - 3 WHERE return_id = v_id;
  CALL sp_set_return_condition(4, 'Resalable');
  CALL sp_review_return(v_id, 'Rejected');
END $$;

COMMIT;