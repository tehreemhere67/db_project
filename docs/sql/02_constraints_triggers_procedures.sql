-- =====================================================================
-- CS 341 Database Systems - Sales and Distribution Order Management System
-- File 2 of 3: CONSTRAINTS, INDEXES, FUNCTIONS, TRIGGERS, STORED PROCEDURES, VIEWS
-- Run AFTER 01_schema_dbdesigner.sql, on PostgreSQL 14+.
-- =====================================================================


-- =====================================================================
-- A. CHECK / UNIQUE CONSTRAINTS  (business rules enforced declaratively)
-- =====================================================================

-- Customer (BR A5, A6)
ALTER TABLE customer ADD CONSTRAINT ck_customer_type
	CHECK (customer_type IN ('Pharmacy','Retailer','Wholesaler','Institutional','Modern Trade','E-commerce'));
ALTER TABLE customer ADD CONSTRAINT ck_customer_status
	CHECK (status IN ('Active','Inactive'));

-- Customer_Assignment (BR A9, A10)
ALTER TABLE customer_assignment ADD CONSTRAINT ck_assignment_dates
	CHECK (end_date IS NULL OR end_date >= start_date);
-- a customer can have only ONE open (end_date IS NULL) assignment at a time
CREATE UNIQUE INDEX uq_customer_active_assignment
	ON customer_assignment (customer_id) WHERE end_date IS NULL;

-- Product (BR C15, C16, C17)
ALTER TABLE product ADD CONSTRAINT ck_product_category
	CHECK (category IN ('Pharmaceutical','FMCG'));
ALTER TABLE product ADD CONSTRAINT ck_product_price
	CHECK (unit_price > 0);
ALTER TABLE product ADD CONSTRAINT ck_product_reorder
	CHECK (reorder_level >= 0);

-- Inventory_Batch (BR D19-D22)
ALTER TABLE inventory_batch ADD CONSTRAINT ck_batch_quantity
	CHECK (available_quantity >= 0);
ALTER TABLE inventory_batch ADD CONSTRAINT uq_batch_product_warehouse_number
	UNIQUE (product_id, warehouse_id, batch_number);

-- Sales_Order (BR E35, F47)
ALTER TABLE sales_order ADD CONSTRAINT ck_order_status
	CHECK (order_status IN ('Pending','Confirmed','Rejected','Partially Fulfilled','Completed','Cancelled'));
ALTER TABLE sales_order ADD CONSTRAINT ck_order_rejection_reason
	CHECK (order_status <> 'Rejected' OR (rejection_reason IS NOT NULL AND length(trim(rejection_reason)) > 0));

-- Order_Item (BR E29, E30)
ALTER TABLE order_item ADD CONSTRAINT ck_order_item_quantity CHECK (quantity > 0);
ALTER TABLE order_item ADD CONSTRAINT ck_order_item_price    CHECK (unit_price > 0);
ALTER TABLE order_item ADD CONSTRAINT uq_order_item_product  UNIQUE (order_id, product_id);

-- Dispatch (BR F48)
ALTER TABLE dispatch ADD CONSTRAINT ck_delivery_status
	CHECK (delivery_status IN ('Pending','Out for Delivery','Delivered'));

-- Dispatch_Item (BR F40)
ALTER TABLE dispatch_item ADD CONSTRAINT ck_dispatch_item_quantity CHECK (quantity_dispatched > 0);

-- Sales_Return / Return_Item (BR G52-G58)
ALTER TABLE sales_return ADD CONSTRAINT ck_return_status
	CHECK (return_status IN ('Pending','Approved','Rejected'));
ALTER TABLE return_item ADD CONSTRAINT ck_return_item_quantity CHECK (return_quantity > 0);
ALTER TABLE return_item ADD CONSTRAINT ck_return_item_reason
	CHECK (length(trim(return_reason)) > 0);
ALTER TABLE return_item ADD CONSTRAINT ck_return_item_condition
	CHECK (product_condition IS NULL OR product_condition IN ('Resalable','Damaged','Expired'));
ALTER TABLE return_item ADD CONSTRAINT ck_return_item_restock
	CHECK (restock_status IN ('Pending','Restocked','Not Restocked'));
ALTER TABLE return_item ADD CONSTRAINT uq_return_item_line
	UNIQUE (return_id, dispatch_item_id);

-- Indexes on foreign keys / frequent filters
CREATE INDEX idx_assignment_rep       ON customer_assignment (rep_id);
CREATE INDEX idx_batch_product_wh     ON inventory_batch (product_id, warehouse_id);
CREATE INDEX idx_batch_expiry         ON inventory_batch (expiry_date);
CREATE INDEX idx_order_customer       ON sales_order (customer_id);
CREATE INDEX idx_order_rep            ON sales_order (rep_id);
CREATE INDEX idx_order_status         ON sales_order (order_status);
CREATE INDEX idx_order_item_order     ON order_item (order_id);
CREATE INDEX idx_dispatch_order       ON dispatch (order_id);
CREATE INDEX idx_dispatch_item_disp   ON dispatch_item (dispatch_id);
CREATE INDEX idx_dispatch_item_oi     ON dispatch_item (order_item_id);
CREATE INDEX idx_dispatch_item_batch  ON dispatch_item (batch_id);
CREATE INDEX idx_return_order         ON sales_return (order_id);
CREATE INDEX idx_return_item_return   ON return_item (return_id);
CREATE INDEX idx_return_item_di       ON return_item (dispatch_item_id);


-- =====================================================================
-- B. HELPER FUNCTIONS  (derived monetary values are computed, never stored - keeps 3NF)
-- =====================================================================

-- Total of an order = SUM(quantity * unit_price)            (BR E31)
CREATE OR REPLACE FUNCTION fn_order_total(p_order_id INT) RETURNS NUMERIC
LANGUAGE sql STABLE AS $$
	SELECT COALESCE(SUM(quantity * unit_price), 0) FROM order_item WHERE order_id = p_order_id;
$$;

-- Quantity of an order item dispatched so far
CREATE OR REPLACE FUNCTION fn_qty_dispatched(p_order_item_id INT) RETURNS INT
LANGUAGE sql STABLE AS $$
	SELECT COALESCE(SUM(quantity_dispatched), 0)::INT FROM dispatch_item WHERE order_item_id = p_order_item_id;
$$;

-- Quantity of a dispatch item already claimed by pending/approved returns
CREATE OR REPLACE FUNCTION fn_qty_returned(p_dispatch_item_id INT) RETURNS INT
LANGUAGE sql STABLE AS $$
	SELECT COALESCE(SUM(ri.return_quantity), 0)::INT
	FROM return_item ri JOIN sales_return sr ON sr.return_id = ri.return_id
	WHERE ri.dispatch_item_id = p_dispatch_item_id AND sr.return_status <> 'Rejected';
$$;

-- Quantity of a dispatch item that can still be returned       (BR G52)
CREATE OR REPLACE FUNCTION fn_qty_returnable(p_dispatch_item_id INT) RETURNS INT
LANGUAGE sql STABLE AS $$
	SELECT COALESCE((SELECT quantity_dispatched - fn_qty_returned(dispatch_item_id)
	                   FROM dispatch_item WHERE dispatch_item_id = p_dispatch_item_id), 0);
$$;

-- Saleable (non-expired) stock of a product in a warehouse     (BR D23, E33)
CREATE OR REPLACE FUNCTION fn_available_stock(p_product_id INT, p_warehouse_id INT) RETURNS INT
LANGUAGE sql STABLE AS $$
	SELECT COALESCE(SUM(available_quantity), 0)::INT FROM inventory_batch
	WHERE product_id = p_product_id AND warehouse_id = p_warehouse_id AND expiry_date > CURRENT_DATE;
$$;


-- =====================================================================
-- C. TRIGGERS
-- =====================================================================

-- T1. Customer_Assignment: assigning a new rep closes the previous assignment  (BR A9, A10)
CREATE OR REPLACE FUNCTION fn_trg_assignment_close_previous() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
	IF NEW.end_date IS NULL THEN
		UPDATE customer_assignment
		   SET end_date = NEW.start_date
		 WHERE customer_id = NEW.customer_id AND end_date IS NULL;
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_assignment_close_previous
	BEFORE INSERT ON customer_assignment
	FOR EACH ROW EXECUTE FUNCTION fn_trg_assignment_close_previous();

-- T2. Sales_Order insert: only active customers, always starts as Pending       (BR A6)
CREATE OR REPLACE FUNCTION fn_trg_order_insert_guard() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE v_status VARCHAR(10);
BEGIN
	SELECT status INTO v_status FROM customer WHERE customer_id = NEW.customer_id;
	IF v_status IS DISTINCT FROM 'Active' THEN
		RAISE EXCEPTION 'Customer % is inactive and cannot be used for new orders', NEW.customer_id;
	END IF;
	IF NEW.order_status <> 'Pending' THEN
		RAISE EXCEPTION 'A new order must start with status Pending';
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_order_insert_guard
	BEFORE INSERT ON sales_order
	FOR EACH ROW EXECUTE FUNCTION fn_trg_order_insert_guard();

-- T3. Order_Item: editable only while order is Pending; price is snapshotted from Product  (BR E32)
CREATE OR REPLACE FUNCTION fn_trg_order_item_guard() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE v_order INT; v_status VARCHAR(20);
BEGIN
	IF TG_OP = 'DELETE' THEN v_order := OLD.order_id; ELSE v_order := NEW.order_id; END IF;

	SELECT order_status INTO v_status FROM sales_order WHERE order_id = v_order;
	IF v_status IS DISTINCT FROM 'Pending' THEN
		RAISE EXCEPTION 'Items of order % cannot be changed because the order is %', v_order, v_status;
	END IF;

	IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;

	IF TG_OP = 'INSERT' THEN
		-- price applicable at booking time is copied from the product catalogue
		NEW.unit_price := (SELECT unit_price FROM product WHERE product_id = NEW.product_id);
	ELSIF TG_OP = 'UPDATE' THEN
		-- BR E32: the price recorded at booking is a snapshot and cannot be changed later
		NEW.unit_price := OLD.unit_price;
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_order_item_guard
	BEFORE INSERT OR UPDATE OR DELETE ON order_item
	FOR EACH ROW EXECUTE FUNCTION fn_trg_order_item_guard();

-- T4. Sales_Order update: legal status transitions + availability validation before confirming
--     (BR E28, E33, F47)
CREATE OR REPLACE FUNCTION fn_trg_order_update_guard() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE v_items INT; r RECORD;
BEGIN
	IF OLD.order_status <> 'Pending'
	   AND (NEW.customer_id <> OLD.customer_id OR NEW.rep_id <> OLD.rep_id OR NEW.warehouse_id <> OLD.warehouse_id) THEN
		RAISE EXCEPTION 'Customer, representative and warehouse of order % can no longer be changed', OLD.order_id;
	END IF;

	IF NEW.order_status = OLD.order_status THEN RETURN NEW; END IF;

	IF NOT (   (OLD.order_status = 'Pending'             AND NEW.order_status IN ('Confirmed','Rejected','Cancelled'))
	        OR (OLD.order_status = 'Confirmed'           AND NEW.order_status IN ('Partially Fulfilled','Completed','Cancelled'))
	        OR (OLD.order_status = 'Partially Fulfilled' AND NEW.order_status = 'Completed')) THEN
		RAISE EXCEPTION 'Invalid status change for order %: % -> %', OLD.order_id, OLD.order_status, NEW.order_status;
	END IF;

	IF NEW.order_status = 'Confirmed' THEN
		SELECT COUNT(*) INTO v_items FROM order_item WHERE order_id = NEW.order_id;
		IF v_items = 0 THEN
			RAISE EXCEPTION 'Order % has no items and cannot be confirmed', NEW.order_id;
		END IF;
		FOR r IN SELECT oi.product_id, p.product_name, oi.quantity
		           FROM order_item oi JOIN product p ON p.product_id = oi.product_id
		          WHERE oi.order_id = NEW.order_id LOOP
			IF fn_available_stock(r.product_id, NEW.warehouse_id) < r.quantity THEN
				RAISE EXCEPTION 'Insufficient non-expired stock for % (requested %, available %)',
					r.product_name, r.quantity, fn_available_stock(r.product_id, NEW.warehouse_id);
			END IF;
		END LOOP;
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_order_update_guard
	BEFORE UPDATE ON sales_order
	FOR EACH ROW EXECUTE FUNCTION fn_trg_order_update_guard();

-- T5. Dispatch: only for confirmed / partially fulfilled orders; delivery status moves forward only
--     (BR F36, F48)
CREATE OR REPLACE FUNCTION fn_trg_dispatch_guard() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE v_status VARCHAR(20);
	v_rank CONSTANT TEXT[] := ARRAY['Pending','Out for Delivery','Delivered'];
BEGIN
	IF TG_OP = 'INSERT' THEN
		SELECT order_status INTO v_status FROM sales_order WHERE order_id = NEW.order_id;
		IF v_status IS NULL OR v_status NOT IN ('Confirmed','Partially Fulfilled') THEN
			RAISE EXCEPTION 'Order % is % - dispatch is allowed only for Confirmed or Partially Fulfilled orders',
				NEW.order_id, COALESCE(v_status, 'missing');
		END IF;
	ELSE
		IF NEW.order_id <> OLD.order_id THEN
			RAISE EXCEPTION 'A dispatch cannot be moved to another order';
		END IF;
		IF array_position(v_rank, NEW.delivery_status) < array_position(v_rank, OLD.delivery_status) THEN
			RAISE EXCEPTION 'Delivery status cannot go back from % to %', OLD.delivery_status, NEW.delivery_status;
		END IF;
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_dispatch_guard
	BEFORE INSERT OR UPDATE ON dispatch
	FOR EACH ROW EXECUTE FUNCTION fn_trg_dispatch_guard();

-- T6. Dispatch_Item validation: same order, same product, same warehouse, not expired,
--     enough stock, never more than ordered                             (BR F40-F44)
CREATE OR REPLACE FUNCTION fn_trg_dispatch_item_validate() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
	v_disp_order INT; v_item_order INT; v_item_product INT; v_item_qty INT;
	v_order_wh INT;
	v_b_product INT; v_b_wh INT; v_b_expiry DATE; v_b_qty INT;
BEGIN
	SELECT order_id INTO v_disp_order FROM dispatch WHERE dispatch_id = NEW.dispatch_id;
	SELECT order_id, product_id, quantity INTO v_item_order, v_item_product, v_item_qty
	  FROM order_item WHERE order_item_id = NEW.order_item_id;
	IF v_disp_order IS DISTINCT FROM v_item_order THEN
		RAISE EXCEPTION 'Order item % does not belong to the order of dispatch %', NEW.order_item_id, NEW.dispatch_id;
	END IF;

	SELECT warehouse_id INTO v_order_wh FROM sales_order WHERE order_id = v_disp_order;

	-- lock the batch row so two concurrent dispatches cannot both take the last units
	SELECT product_id, warehouse_id, expiry_date, available_quantity
	  INTO v_b_product, v_b_wh, v_b_expiry, v_b_qty
	  FROM inventory_batch WHERE batch_id = NEW.batch_id FOR UPDATE;

	IF v_b_product <> v_item_product THEN
		RAISE EXCEPTION 'Batch % is a different product from order item %', NEW.batch_id, NEW.order_item_id;
	END IF;
	IF v_b_wh <> v_order_wh THEN
		RAISE EXCEPTION 'Batch % is not stored in the warehouse assigned to order %', NEW.batch_id, v_disp_order;
	END IF;
	IF v_b_expiry <= CURRENT_DATE THEN
		RAISE EXCEPTION 'Batch % is expired (expiry %) and cannot be dispatched', NEW.batch_id, v_b_expiry;
	END IF;
	IF v_b_qty < NEW.quantity_dispatched THEN
		RAISE EXCEPTION 'Batch % has only % units available (requested %)', NEW.batch_id, v_b_qty, NEW.quantity_dispatched;
	END IF;
	IF fn_qty_dispatched(NEW.order_item_id) + NEW.quantity_dispatched > v_item_qty THEN
		RAISE EXCEPTION 'Dispatching % would exceed the ordered quantity % of order item %',
			NEW.quantity_dispatched, v_item_qty, NEW.order_item_id;
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_dispatch_item_validate
	BEFORE INSERT ON dispatch_item
	FOR EACH ROW EXECUTE FUNCTION fn_trg_dispatch_item_validate();

-- T7. Dispatch_Item applied: reduce batch stock and refresh order status        (BR F45, F46, F47)
CREATE OR REPLACE FUNCTION fn_trg_dispatch_item_apply() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE v_order INT; v_new_status VARCHAR(20);
BEGIN
	UPDATE inventory_batch
	   SET available_quantity = available_quantity - NEW.quantity_dispatched
	 WHERE batch_id = NEW.batch_id;

	SELECT order_id INTO v_order FROM dispatch WHERE dispatch_id = NEW.dispatch_id;

	IF EXISTS (SELECT 1 FROM order_item oi
	            WHERE oi.order_id = v_order AND fn_qty_dispatched(oi.order_item_id) < oi.quantity) THEN
		v_new_status := 'Partially Fulfilled';
	ELSE
		v_new_status := 'Completed';
	END IF;

	UPDATE sales_order SET order_status = v_new_status
	 WHERE order_id = v_order AND order_status <> v_new_status;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_dispatch_item_apply
	AFTER INSERT ON dispatch_item
	FOR EACH ROW EXECUTE FUNCTION fn_trg_dispatch_item_apply();

-- T8. Dispatch_Item is immutable once recorded (stock has already been reduced)
CREATE OR REPLACE FUNCTION fn_trg_dispatch_item_immutable() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'Dispatch items cannot be changed or deleted once recorded';
END $$;
CREATE TRIGGER trg_dispatch_item_immutable
	BEFORE UPDATE OR DELETE ON dispatch_item
	FOR EACH ROW EXECUTE FUNCTION fn_trg_dispatch_item_immutable();

-- T9. Sales_Return insert: order must already have a dispatch; starts as Pending  (BR G49)
CREATE OR REPLACE FUNCTION fn_trg_return_insert_guard() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM dispatch WHERE order_id = NEW.order_id) THEN
		RAISE EXCEPTION 'Order % has no dispatch, so nothing can be returned', NEW.order_id;
	END IF;
	IF NEW.return_status <> 'Pending' THEN
		RAISE EXCEPTION 'A new return must start with status Pending';
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_return_insert_guard
	BEFORE INSERT ON sales_return
	FOR EACH ROW EXECUTE FUNCTION fn_trg_return_insert_guard();

-- T10. Return_Item validation: same order, quantity <= returnable, only condition editable  (BR G50-G52, G55)
CREATE OR REPLACE FUNCTION fn_trg_return_item_validate() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE v_ret_order INT; v_ret_status VARCHAR(20); v_disp_order INT; v_returnable INT;
BEGIN
	SELECT order_id, return_status INTO v_ret_order, v_ret_status
	  FROM sales_return WHERE return_id = NEW.return_id;

	IF TG_OP = 'INSERT' THEN
		IF v_ret_status <> 'Pending' THEN
			RAISE EXCEPTION 'Items can only be added to a Pending return';
		END IF;
		SELECT d.order_id INTO v_disp_order
		  FROM dispatch_item di JOIN dispatch d ON d.dispatch_id = di.dispatch_id
		 WHERE di.dispatch_item_id = NEW.dispatch_item_id;
		IF v_disp_order IS DISTINCT FROM v_ret_order THEN
			RAISE EXCEPTION 'Dispatch item % does not belong to order % of return %',
				NEW.dispatch_item_id, v_ret_order, NEW.return_id;
		END IF;
		v_returnable := fn_qty_returnable(NEW.dispatch_item_id);
		IF NEW.return_quantity > v_returnable THEN
			RAISE EXCEPTION 'Return quantity % exceeds returnable quantity % for dispatch item %',
				NEW.return_quantity, v_returnable, NEW.dispatch_item_id;
		END IF;
		NEW.restock_status := 'Pending';
	ELSE
		IF NEW.return_id <> OLD.return_id OR NEW.dispatch_item_id <> OLD.dispatch_item_id
		   OR NEW.return_quantity <> OLD.return_quantity OR NEW.return_reason <> OLD.return_reason THEN
			RAISE EXCEPTION 'Only the condition of a return item can be edited';
		END IF;
		IF NEW.product_condition IS DISTINCT FROM OLD.product_condition AND v_ret_status <> 'Pending' THEN
			RAISE EXCEPTION 'Condition can only be set while the return is Pending';
		END IF;
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_return_item_validate
	BEFORE INSERT OR UPDATE ON return_item
	FOR EACH ROW EXECUTE FUNCTION fn_trg_return_item_validate();

-- T11. Sales_Return review: Pending -> Approved/Rejected only; approval needs conditions  (BR G54, G55)
CREATE OR REPLACE FUNCTION fn_trg_return_status_guard() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
	IF NEW.return_status = OLD.return_status THEN RETURN NEW; END IF;
	IF OLD.return_status <> 'Pending' THEN
		RAISE EXCEPTION 'Return % has already been %', OLD.return_id, OLD.return_status;
	END IF;
	IF NEW.return_status = 'Approved' THEN
		IF NOT EXISTS (SELECT 1 FROM return_item WHERE return_id = NEW.return_id) THEN
			RAISE EXCEPTION 'Return % has no items', NEW.return_id;
		END IF;
		IF EXISTS (SELECT 1 FROM return_item WHERE return_id = NEW.return_id AND product_condition IS NULL) THEN
			RAISE EXCEPTION 'Set the condition of every returned item before approving return %', NEW.return_id;
		END IF;
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_return_status_guard
	BEFORE UPDATE OF return_status ON sales_return
	FOR EACH ROW EXECUTE FUNCTION fn_trg_return_status_guard();

-- T12. Return reviewed: restock only approved + Resalable (+ unexpired batch) items  (BR G56-G58)
CREATE OR REPLACE FUNCTION fn_trg_return_restock() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE r RECORD;
BEGIN
	IF NEW.return_status = OLD.return_status THEN RETURN NEW; END IF;

	FOR r IN SELECT ri.return_item_id, ri.return_quantity, ri.product_condition,
	                di.batch_id, ib.expiry_date
	           FROM return_item ri
	           JOIN dispatch_item di  ON di.dispatch_item_id = ri.dispatch_item_id
	           JOIN inventory_batch ib ON ib.batch_id = di.batch_id
	          WHERE ri.return_id = NEW.return_id LOOP
		IF NEW.return_status = 'Approved'
		   AND r.product_condition = 'Resalable' AND r.expiry_date > CURRENT_DATE THEN
			UPDATE inventory_batch SET available_quantity = available_quantity + r.return_quantity
			 WHERE batch_id = r.batch_id;
			UPDATE return_item SET restock_status = 'Restocked' WHERE return_item_id = r.return_item_id;
		ELSE
			UPDATE return_item SET restock_status = 'Not Restocked' WHERE return_item_id = r.return_item_id;
		END IF;
	END LOOP;
	RETURN NEW;
END $$;
CREATE TRIGGER trg_return_restock
	AFTER UPDATE OF return_status ON sales_return
	FOR EACH ROW EXECUTE FUNCTION fn_trg_return_restock();


-- =====================================================================
-- D. STORED PROCEDURES  (called with CALL; each call is one atomic transaction)
-- =====================================================================

-- SP1. Assign (or reassign) a customer to a representative; previous assignment is closed by T1
CREATE OR REPLACE PROCEDURE sp_assign_customer(p_customer_id INT, p_rep_id INT, p_start_date DATE DEFAULT CURRENT_DATE)
LANGUAGE plpgsql AS $$
BEGIN
	INSERT INTO customer_assignment (customer_id, rep_id, start_date) VALUES (p_customer_id, p_rep_id, p_start_date);
END $$;

-- SP2. Activate / deactivate a customer (records are never deleted)          (BR A6)
CREATE OR REPLACE PROCEDURE sp_set_customer_status(p_customer_id INT, p_status VARCHAR)
LANGUAGE plpgsql AS $$
BEGIN
	UPDATE customer SET status = p_status WHERE customer_id = p_customer_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Customer % not found', p_customer_id; END IF;
	IF p_status = 'Inactive' THEN
		UPDATE customer_assignment SET end_date = CURRENT_DATE
		 WHERE customer_id = p_customer_id AND end_date IS NULL;
	END IF;
END $$;

-- SP3. Book an order with all its items in one transaction
--      p_items = '[{"product_id":1,"quantity":50},{"product_id":3,"quantity":20}]'
--      The rep must currently be assigned to the customer.
CREATE OR REPLACE PROCEDURE sp_create_order(
	p_customer_id INT, p_rep_id INT, p_warehouse_id INT, p_items JSONB, INOUT p_order_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE e JSONB;
BEGIN
	IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
		RAISE EXCEPTION 'An order must contain at least one item';
	END IF;
	IF NOT EXISTS (SELECT 1 FROM customer_assignment
	                WHERE customer_id = p_customer_id AND rep_id = p_rep_id AND end_date IS NULL) THEN
		RAISE EXCEPTION 'Customer % is not currently assigned to representative %', p_customer_id, p_rep_id;
	END IF;

	INSERT INTO sales_order (customer_id, rep_id, warehouse_id)
	VALUES (p_customer_id, p_rep_id, p_warehouse_id) RETURNING order_id INTO p_order_id;

	FOR e IN SELECT * FROM jsonb_array_elements(p_items) LOOP
		-- unit_price is omitted on purpose: trigger T3 copies the current catalogue price
		INSERT INTO order_item (order_id, product_id, quantity)
		VALUES (p_order_id, (e->>'product_id')::INT, (e->>'quantity')::INT);
	END LOOP;
END $$;

-- SP4. Confirm an order (availability is validated by trigger T4)
CREATE OR REPLACE PROCEDURE sp_confirm_order(p_order_id INT)
LANGUAGE plpgsql AS $$
BEGIN
	UPDATE sales_order SET order_status = 'Confirmed' WHERE order_id = p_order_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Order % not found', p_order_id; END IF;
END $$;

-- SP5. Reject an order with a mandatory reason                               (BR E35)
CREATE OR REPLACE PROCEDURE sp_reject_order(p_order_id INT, p_reason TEXT)
LANGUAGE plpgsql AS $$
BEGIN
	UPDATE sales_order SET order_status = 'Rejected', rejection_reason = p_reason WHERE order_id = p_order_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Order % not found', p_order_id; END IF;
END $$;

-- SP6. Cancel an order that has not been dispatched
CREATE OR REPLACE PROCEDURE sp_cancel_order(p_order_id INT)
LANGUAGE plpgsql AS $$
BEGIN
	IF EXISTS (SELECT 1 FROM dispatch_item di JOIN dispatch d ON d.dispatch_id = di.dispatch_id
	            WHERE d.order_id = p_order_id) THEN
		RAISE EXCEPTION 'Order % has already been dispatched and cannot be cancelled', p_order_id;
	END IF;
	UPDATE sales_order SET order_status = 'Cancelled' WHERE order_id = p_order_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Order % not found', p_order_id; END IF;
END $$;

-- SP7. Create a dispatch with its items (partial dispatches allowed)
--      p_items = '[{"order_item_id":1,"batch_id":4,"quantity":30}]'
CREATE OR REPLACE PROCEDURE sp_create_dispatch(
	p_order_id INT, p_delivery_person VARCHAR, p_items JSONB, INOUT p_dispatch_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE e JSONB;
BEGIN
	IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
		RAISE EXCEPTION 'A dispatch must contain at least one item';
	END IF;
	INSERT INTO dispatch (order_id, delivery_person) VALUES (p_order_id, p_delivery_person)
	RETURNING dispatch_id INTO p_dispatch_id;

	FOR e IN SELECT * FROM jsonb_array_elements(p_items) LOOP
		INSERT INTO dispatch_item (dispatch_id, order_item_id, batch_id, quantity_dispatched)
		VALUES (p_dispatch_id, (e->>'order_item_id')::INT, (e->>'batch_id')::INT, (e->>'quantity')::INT);
	END LOOP;
END $$;

-- SP8. Move a dispatch through Pending -> Out for Delivery -> Delivered
CREATE OR REPLACE PROCEDURE sp_update_delivery_status(p_dispatch_id INT, p_status VARCHAR)
LANGUAGE plpgsql AS $$
BEGIN
	UPDATE dispatch SET delivery_status = p_status WHERE dispatch_id = p_dispatch_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Dispatch % not found', p_dispatch_id; END IF;
END $$;

-- SP9. Record a return request with its items
--      p_items = '[{"dispatch_item_id":2,"quantity":5,"reason":"Damaged in transit"}]'
CREATE OR REPLACE PROCEDURE sp_create_return(p_order_id INT, p_items JSONB, INOUT p_return_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE e JSONB;
BEGIN
	IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
		RAISE EXCEPTION 'A return must contain at least one item';
	END IF;
	INSERT INTO sales_return (order_id) VALUES (p_order_id) RETURNING return_id INTO p_return_id;

	FOR e IN SELECT * FROM jsonb_array_elements(p_items) LOOP
		INSERT INTO return_item (return_id, dispatch_item_id, return_quantity, return_reason)
		VALUES (p_return_id, (e->>'dispatch_item_id')::INT, (e->>'quantity')::INT, e->>'reason');
	END LOOP;
END $$;

-- SP10. Inspect a returned item and record its condition (Resalable / Damaged / Expired)
CREATE OR REPLACE PROCEDURE sp_set_return_condition(p_return_item_id INT, p_condition VARCHAR)
LANGUAGE plpgsql AS $$
BEGIN
	UPDATE return_item SET product_condition = p_condition WHERE return_item_id = p_return_item_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Return item % not found', p_return_item_id; END IF;
END $$;

-- SP11. Approve or reject a return; inventory is adjusted by trigger T12
CREATE OR REPLACE PROCEDURE sp_review_return(p_return_id INT, p_decision VARCHAR)
LANGUAGE plpgsql AS $$
BEGIN
	IF p_decision NOT IN ('Approved','Rejected') THEN
		RAISE EXCEPTION 'Decision must be Approved or Rejected';
	END IF;
	UPDATE sales_return SET return_status = p_decision WHERE return_id = p_return_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Return % not found', p_return_id; END IF;
END $$;


-- =====================================================================
-- E. VIEWS  (reports and derived values)
-- =====================================================================

-- Order lines with derived subtotal and fulfilment progress
CREATE OR REPLACE VIEW v_order_item_detail AS
SELECT oi.order_item_id, oi.order_id, oi.product_id, p.product_name, p.category,
       oi.quantity, oi.unit_price,
       oi.quantity * oi.unit_price           AS line_total,
       fn_qty_dispatched(oi.order_item_id)   AS qty_dispatched,
       oi.quantity - fn_qty_dispatched(oi.order_item_id) AS qty_outstanding
FROM order_item oi JOIN product p ON p.product_id = oi.product_id;

-- One row per order: who, where, total, and how much has been delivered
CREATE OR REPLACE VIEW v_order_summary AS
SELECT so.order_id, so.order_date, so.order_status, so.rejection_reason,
       c.customer_id, c.customer_name, sr.rep_id, sr.rep_name,
       w.warehouse_id, w.warehouse_name,
       COUNT(d.order_item_id)                       AS item_count,
       COALESCE(SUM(d.line_total), 0)               AS order_total,
       COALESCE(SUM(d.quantity), 0)                 AS qty_ordered,
       COALESCE(SUM(d.qty_dispatched), 0)           AS qty_dispatched,
       COALESCE(SUM(d.qty_outstanding), 0)          AS qty_outstanding
FROM sales_order so
JOIN customer c              ON c.customer_id  = so.customer_id
JOIN sales_representative sr ON sr.rep_id      = so.rep_id
JOIN warehouse w             ON w.warehouse_id = so.warehouse_id
LEFT JOIN v_order_item_detail d ON d.order_id  = so.order_id
GROUP BY so.order_id, c.customer_id, sr.rep_id, w.warehouse_id;

-- Batch-level expiry status
CREATE OR REPLACE VIEW v_batch_expiry AS
SELECT ib.batch_id, ib.batch_number, p.product_id, p.product_name, w.warehouse_id, w.warehouse_name,
       ib.expiry_date, ib.available_quantity,
       (ib.expiry_date - CURRENT_DATE) AS days_to_expiry,
       CASE WHEN ib.expiry_date <= CURRENT_DATE            THEN 'Expired'
            WHEN ib.expiry_date <= CURRENT_DATE + 90       THEN 'Near Expiry'
            ELSE 'OK' END AS expiry_status
FROM inventory_batch ib
JOIN product p   ON p.product_id   = ib.product_id
JOIN warehouse w ON w.warehouse_id = ib.warehouse_id;

-- Stock per product per warehouse (total vs saleable)
CREATE OR REPLACE VIEW v_inventory_by_warehouse AS
SELECT w.warehouse_id, w.warehouse_name, p.product_id, p.product_name, p.category,
       SUM(ib.available_quantity)                                                   AS total_quantity,
       COALESCE(SUM(ib.available_quantity) FILTER (WHERE ib.expiry_date > CURRENT_DATE), 0) AS saleable_quantity
FROM inventory_batch ib
JOIN product p   ON p.product_id   = ib.product_id
JOIN warehouse w ON w.warehouse_id = ib.warehouse_id
GROUP BY w.warehouse_id, p.product_id;

-- Products whose total saleable stock is below the reorder level   (BR C17)
CREATE OR REPLACE VIEW v_low_stock AS
SELECT p.product_id, p.product_name, p.category, p.reorder_level,
       COALESCE(SUM(ib.available_quantity) FILTER (WHERE ib.expiry_date > CURRENT_DATE), 0) AS saleable_quantity
FROM product p LEFT JOIN inventory_batch ib ON ib.product_id = p.product_id
GROUP BY p.product_id
HAVING COALESCE(SUM(ib.available_quantity) FILTER (WHERE ib.expiry_date > CURRENT_DATE), 0) < p.reorder_level;

-- Sales lines: only orders that are real sales (not Pending / Rejected / Cancelled)   (BR E36)
CREATE OR REPLACE VIEW v_sales_lines AS
SELECT so.order_id, so.order_date, so.customer_id, c.customer_name, so.rep_id, sr.rep_name,
       oi.product_id, p.product_name, p.category, oi.quantity, oi.unit_price,
       oi.quantity * oi.unit_price AS line_total
FROM sales_order so
JOIN order_item oi           ON oi.order_id = so.order_id
JOIN product p               ON p.product_id = oi.product_id
JOIN customer c              ON c.customer_id = so.customer_id
JOIN sales_representative sr ON sr.rep_id = so.rep_id
WHERE so.order_status IN ('Confirmed','Partially Fulfilled','Completed');

CREATE OR REPLACE VIEW v_sales_by_customer AS
SELECT customer_id, customer_name, COUNT(DISTINCT order_id) AS orders, SUM(line_total) AS total_sales
FROM v_sales_lines GROUP BY customer_id, customer_name;

CREATE OR REPLACE VIEW v_sales_by_product AS
SELECT product_id, product_name, category, SUM(quantity) AS units_sold, SUM(line_total) AS total_sales
FROM v_sales_lines GROUP BY product_id, product_name, category;

CREATE OR REPLACE VIEW v_sales_by_rep AS
SELECT rep_id, rep_name, COUNT(DISTINCT order_id) AS orders, SUM(line_total) AS total_sales
FROM v_sales_lines GROUP BY rep_id, rep_name;

-- Return summary per return
CREATE OR REPLACE VIEW v_return_summary AS
SELECT sr.return_id, sr.return_date, sr.return_status, sr.order_id, c.customer_name,
       COUNT(ri.return_item_id)                                          AS item_lines,
       COALESCE(SUM(ri.return_quantity), 0)                              AS qty_returned,
       COALESCE(SUM(ri.return_quantity) FILTER (WHERE ri.restock_status = 'Restocked'), 0) AS qty_restocked
FROM sales_return sr
JOIN sales_order so ON so.order_id = sr.order_id
JOIN customer c     ON c.customer_id = so.customer_id
LEFT JOIN return_item ri ON ri.return_id = sr.return_id
GROUP BY sr.return_id, c.customer_name;
