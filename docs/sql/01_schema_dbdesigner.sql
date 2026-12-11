-- =====================================================================
-- CS 341 Database Systems - Sales and Distribution Order Management System
-- File 1 of 3: TABLE STRUCTURE (PostgreSQL)  -- import this into DBDesigner
-- Contains only CREATE TABLE, PRIMARY KEY, FOREIGN KEY, NOT NULL, DEFAULT,
-- and simple UNIQUE constraints so that DBDesigner can parse it and draw the diagram.
-- CHECK constraints, composite UNIQUE, indexes, triggers, procedures and views
-- are in 02_constraints_triggers_procedures.sql.
-- =====================================================================

CREATE TABLE sales_representative (
	rep_id          SERIAL        NOT NULL,
	rep_name        VARCHAR(100)  NOT NULL,
	phone           VARCHAR(20)   NOT NULL,
	email           VARCHAR(100)  NOT NULL UNIQUE,
	CONSTRAINT sales_representative_pk PRIMARY KEY (rep_id)
);

CREATE TABLE customer (
	customer_id     SERIAL        NOT NULL,
	customer_name   VARCHAR(150)  NOT NULL,
	customer_type   VARCHAR(30)   NOT NULL,
	phone           VARCHAR(20)   NOT NULL,
	address         VARCHAR(255)  NOT NULL,
	status          VARCHAR(10)   NOT NULL DEFAULT 'Active',
	CONSTRAINT customer_pk PRIMARY KEY (customer_id)
);

CREATE TABLE customer_assignment (
	assignment_id   SERIAL        NOT NULL,
	customer_id     INTEGER       NOT NULL,
	rep_id          INTEGER       NOT NULL,
	start_date      DATE          NOT NULL DEFAULT CURRENT_DATE,
	end_date        DATE,
	CONSTRAINT customer_assignment_pk PRIMARY KEY (assignment_id)
);

CREATE TABLE product (
	product_id      SERIAL        NOT NULL,
	product_name    VARCHAR(150)  NOT NULL UNIQUE,
	category        VARCHAR(20)   NOT NULL,
	unit_price      NUMERIC(10,2) NOT NULL,
	reorder_level   INTEGER       NOT NULL DEFAULT 0,
	CONSTRAINT product_pk PRIMARY KEY (product_id)
);

CREATE TABLE warehouse (
	warehouse_id    SERIAL        NOT NULL,
	warehouse_name  VARCHAR(100)  NOT NULL UNIQUE,
	location        VARCHAR(255)  NOT NULL,
	CONSTRAINT warehouse_pk PRIMARY KEY (warehouse_id)
);

CREATE TABLE inventory_batch (
	batch_id            SERIAL       NOT NULL,
	product_id          INTEGER      NOT NULL,
	warehouse_id        INTEGER      NOT NULL,
	batch_number        VARCHAR(50)  NOT NULL,
	expiry_date         DATE         NOT NULL,
	available_quantity  INTEGER      NOT NULL DEFAULT 0,
	CONSTRAINT inventory_batch_pk PRIMARY KEY (batch_id)
);

CREATE TABLE sales_order (
	order_id          SERIAL       NOT NULL,
	customer_id       INTEGER      NOT NULL,
	rep_id            INTEGER      NOT NULL,
	warehouse_id      INTEGER      NOT NULL,
	order_date        DATE         NOT NULL DEFAULT CURRENT_DATE,
	order_status      VARCHAR(20)  NOT NULL DEFAULT 'Pending',
	rejection_reason  VARCHAR(255),
	CONSTRAINT sales_order_pk PRIMARY KEY (order_id)
);

CREATE TABLE order_item (
	order_item_id   SERIAL         NOT NULL,
	order_id        INTEGER        NOT NULL,
	product_id      INTEGER        NOT NULL,
	quantity        INTEGER        NOT NULL,
	unit_price      NUMERIC(10,2)  NOT NULL,
	CONSTRAINT order_item_pk PRIMARY KEY (order_item_id)
);

CREATE TABLE dispatch (
	dispatch_id       SERIAL        NOT NULL,
	order_id          INTEGER       NOT NULL,
	dispatch_date     DATE          NOT NULL DEFAULT CURRENT_DATE,
	delivery_person   VARCHAR(100)  NOT NULL,
	delivery_status   VARCHAR(20)   NOT NULL DEFAULT 'Pending',
	CONSTRAINT dispatch_pk PRIMARY KEY (dispatch_id)
);

CREATE TABLE dispatch_item (
	dispatch_item_id     SERIAL   NOT NULL,
	dispatch_id          INTEGER  NOT NULL,
	order_item_id        INTEGER  NOT NULL,
	batch_id             INTEGER  NOT NULL,
	quantity_dispatched  INTEGER  NOT NULL,
	CONSTRAINT dispatch_item_pk PRIMARY KEY (dispatch_item_id)
);

CREATE TABLE sales_return (
	return_id      SERIAL       NOT NULL,
	order_id       INTEGER      NOT NULL,
	return_date    DATE         NOT NULL DEFAULT CURRENT_DATE,
	return_status  VARCHAR(20)  NOT NULL DEFAULT 'Pending',
	CONSTRAINT sales_return_pk PRIMARY KEY (return_id)
);

CREATE TABLE return_item (
	return_item_id     SERIAL        NOT NULL,
	return_id          INTEGER       NOT NULL,
	dispatch_item_id   INTEGER       NOT NULL,
	return_quantity    INTEGER       NOT NULL,
	return_reason      VARCHAR(255)  NOT NULL,
	product_condition  VARCHAR(20),
	restock_status     VARCHAR(20)   NOT NULL DEFAULT 'Pending',
	CONSTRAINT return_item_pk PRIMARY KEY (return_item_id)
);

-- ------------------------- FOREIGN KEYS ------------------------------
ALTER TABLE customer_assignment ADD CONSTRAINT customer_assignment_fk_customer
	FOREIGN KEY (customer_id) REFERENCES customer(customer_id);
ALTER TABLE customer_assignment ADD CONSTRAINT customer_assignment_fk_rep
	FOREIGN KEY (rep_id) REFERENCES sales_representative(rep_id);

ALTER TABLE inventory_batch ADD CONSTRAINT inventory_batch_fk_product
	FOREIGN KEY (product_id) REFERENCES product(product_id);
ALTER TABLE inventory_batch ADD CONSTRAINT inventory_batch_fk_warehouse
	FOREIGN KEY (warehouse_id) REFERENCES warehouse(warehouse_id);

ALTER TABLE sales_order ADD CONSTRAINT sales_order_fk_customer
	FOREIGN KEY (customer_id) REFERENCES customer(customer_id);
ALTER TABLE sales_order ADD CONSTRAINT sales_order_fk_rep
	FOREIGN KEY (rep_id) REFERENCES sales_representative(rep_id);
ALTER TABLE sales_order ADD CONSTRAINT sales_order_fk_warehouse
	FOREIGN KEY (warehouse_id) REFERENCES warehouse(warehouse_id);

ALTER TABLE order_item ADD CONSTRAINT order_item_fk_order
	FOREIGN KEY (order_id) REFERENCES sales_order(order_id);
ALTER TABLE order_item ADD CONSTRAINT order_item_fk_product
	FOREIGN KEY (product_id) REFERENCES product(product_id);

ALTER TABLE dispatch ADD CONSTRAINT dispatch_fk_order
	FOREIGN KEY (order_id) REFERENCES sales_order(order_id);

ALTER TABLE dispatch_item ADD CONSTRAINT dispatch_item_fk_dispatch
	FOREIGN KEY (dispatch_id) REFERENCES dispatch(dispatch_id);
ALTER TABLE dispatch_item ADD CONSTRAINT dispatch_item_fk_order_item
	FOREIGN KEY (order_item_id) REFERENCES order_item(order_item_id);
ALTER TABLE dispatch_item ADD CONSTRAINT dispatch_item_fk_batch
	FOREIGN KEY (batch_id) REFERENCES inventory_batch(batch_id);

ALTER TABLE sales_return ADD CONSTRAINT sales_return_fk_order
	FOREIGN KEY (order_id) REFERENCES sales_order(order_id);

ALTER TABLE return_item ADD CONSTRAINT return_item_fk_return
	FOREIGN KEY (return_id) REFERENCES sales_return(return_id);
ALTER TABLE return_item ADD CONSTRAINT return_item_fk_dispatch_item
	FOREIGN KEY (dispatch_item_id) REFERENCES dispatch_item(dispatch_item_id);
