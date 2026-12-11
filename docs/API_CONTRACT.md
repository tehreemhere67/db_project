# API Contract — front end ↔ backend

The React app only calls the functions in `src/api/client.ts`. Either implement these
REST endpoints (set `VITE_API_MODE=real`, `VITE_API_BASE=/api`) or replace
`src/api/http.ts`. Response JSON must match the types in `src/types.ts`.

**Golden rule:** every mutation maps to one existing database object, and the
PostgreSQL exception message must be returned in the response body as
`{ "message": "..." }` with a 4xx/5xx status. The UI shows that text verbatim.

## Endpoints

| Method & path | DB object / procedure |
|---|---|
| `GET /customers` · `POST /customers` · `PATCH /customers/{id}` | `customer` |
| `POST /customers/{id}/status` `{status}` | `sp_set_customer_status` |
| `GET /reps` · `POST /reps` · `PATCH /reps/{id}` | `sales_representative` |
| `GET /assignments?customerId=` · `POST /assignments` `{customerId,repId,startDate?}` | `sp_assign_customer` (trigger T1 closes the previous open assignment) |
| `GET /products` · `POST /products` · `PATCH /products/{id}` | `product` |
| `GET /warehouses` · `POST /warehouses` | `warehouse` |
| `GET /batches?productId=&warehouseId=` | `inventory_batch` |
| `GET /stock-check?productId=&warehouseId=` | `fn_available_stock` |
| `GET /orders?status=&customerId=&repId=` | `v_order_summary` |
| `GET /orders/{id}` → `{summary, items}` | `v_order_summary` + `v_order_item_detail` |
| `POST /orders` `{customerId,repId,warehouseId,items:[{productId,quantity}]}` | `sp_create_order` |
| `POST /orders/{id}/confirm` | `sp_confirm_order` (T4 checks stock) |
| `POST /orders/{id}/reject` `{reason}` | `sp_reject_order` |
| `POST /orders/{id}/cancel` | `sp_cancel_order` |
| `GET /dispatches?orderId=` · `GET /dispatches/{id}` | `dispatch`, `dispatch_item` |
| `POST /dispatches` `{orderId,deliveryPerson,items:[{orderItemId,batchId,quantity}]}` | `sp_create_dispatch` (T5/T6/T7) |
| `PATCH /dispatches/{id}/status` `{status}` | `sp_update_delivery_status` |
| `GET /returns?status=` | `v_return_summary` |
| `GET /returns/{id}` → `{summary, items}` | `v_return_summary` + return items |
| `GET /returns/returnable?orderId=` | `fn_qty_returnable` per dispatch item |
| `POST /returns` `{orderId,items:[{dispatchItemId,quantity,reason}]}` | `sp_create_return` |
| `PATCH /return-items/{id}/condition` `{condition}` | `sp_set_return_condition` |
| `POST /returns/{id}/review` `{decision}` | `sp_review_return` (T11/T12) |
| `GET /reports/sales?by=customer\|product\|rep` | `v_sales_by_customer\|product\|rep` |
| `GET /reports/sales-lines` | `v_sales_lines` |
| `GET /reports/inventory` | `v_inventory_by_warehouse` |
| `GET /reports/low-stock` | `v_low_stock` |
| `GET /reports/batches` | `v_batch_expiry` |
| `GET /dashboard` | counts derived from the tables |

## Notes

- Enum strings are case sensitive (`Partially Fulfilled`, `Out for Delivery`, ...) —
  copy `src/constants.ts`.
- Money: numbers with 2 decimals; dates `YYYY-MM-DD`.
- The mock (`VITE_API_MODE=mock`, default) already implements every rule, including
  the trigger messages, so the UI can be demonstrated without the backend.
