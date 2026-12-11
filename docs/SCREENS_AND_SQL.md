# Screens, navigation, SQL and CRUD map
For report section 7 (screen-by-screen functionality). Every screen is reached from
the left navigation; the role selector at sign-in controls which items are visible.

| # | Screen (route) | Role | Purpose / actions | SQL used | CRUD |
|---|---|---|---|---|---|
| 1 | Dashboard `/dashboard` | all | Counters and queues per role; shortcuts | `v_order_summary`, counts on tables | R |
| 2 | Customers `/admin/customers` | Admin | List/search, create, edit, deactivate/reactivate | `customer`, `sp_set_customer_status` | CRUD |
| 3 | Representatives `/admin/reps` | Admin | List, create, edit reps; view assignment history | `sales_representative`, `customer_assignment` | CRU |
| 4 | Assignments `/admin/assignments` | Admin | Assign customer to rep, see open/closed history | `sp_assign_customer` (T1) | CR |
| 5 | Products & Warehouses `/admin/catalogue` | Admin | Product catalogue CRUD, warehouse create | `product`, `warehouse` | CRU |
| 6 | My Customers `/sales/customers` | Sales Rep | Customers currently assigned to the signed-in rep | `customer_assignment` join `customer` | R |
| 7 | Catalogue `/sales/catalogue` | Sales Rep | Browse price + saleable stock by warehouse | `product`, `fn_available_stock`, `inventory_batch` | R |
| 8 | Book Order `/sales/orders/new` | Sales Rep | Build multi-line order, live total, submit | `sp_create_order` (T2/T3) | C |
| 9 | My Orders `/sales/orders` | Sales Rep | Order list + line detail and dispatch progress | `v_order_summary`, `v_order_item_detail` | R |
| 10 | Pending Orders `/ops/orders` | Ops | Review order, per-line stock check, confirm / reject / cancel | `sp_confirm_order`, `sp_reject_order`, `sp_cancel_order`, `fn_available_stock` | RU |
| 11 | Fulfilment `/ops/fulfilment` | Ops | Allocate batches and create (partial) dispatch; advance delivery status | `sp_create_dispatch` (T5–T7), `sp_update_delivery_status` | CRU |
| 12 | Dispatch Register `/ops/dispatches` | Ops | All dispatches, expandable items, delivery status forward-only | `dispatch`, `dispatch_item` | RU |
| 13 | Inventory `/ops/inventory` | Ops | Stock by warehouse, batch expiry buckets, low stock | `v_inventory_by_warehouse`, `v_batch_expiry`, `v_low_stock` | R |
| 14 | Returns `/returns` | Returns | Register returns, record a return capped at returnable qty | `v_return_summary`, `fn_qty_returnable`, `sp_create_return` | CR |
| 15 | Return Detail `/returns/:id` | Returns | Set item condition, approve/reject, see restock outcome | `sp_set_return_condition`, `sp_review_return` (T10–T12) | RU |
| 16 | Reports `/reports` | Admin/Ops/Returns | Tabs: sales by customer/product/rep, order fulfilment, returns, inventory, batch expiry, low stock | `v_sales_*`, `v_order_summary`, `v_return_summary`, `v_inventory_by_warehouse`, `v_batch_expiry`, `v_low_stock` | R |

**Navigation flow:** Sign-in → Dashboard → (role menus). Sales flow: My Customers →
Book Order → My Orders. Ops flow: Pending Orders → Confirm → Fulfilment & Dispatch →
Dispatch Register. Returns flow: Returns → New Return → Return Detail → Approve/Reject.

**Requirements covered by the UI:** every use case in report §2.3, and every business
rule produces a visible outcome (invalid quantity blocked in form; inactive customer,
short stock, expired batch, over-dispatch and over-return rejected with the database
message shown in a toast; approval requires a condition on every item; only resalable
and unexpired goods are restocked).
