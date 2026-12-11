# Sales & Distribution Order Management System — Front End

CS 341 Database Systems. React application for the PostgreSQL schema in
`01_schema_dbdesigner.sql` and `02_constraints_triggers_procedures.sql`
(kept with the project deliverables, not in this folder).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

Starts against an in-memory **mock API**, so every screen and business rule can be
demonstrated without a database or backend.

Other commands:

```bash
npm run typecheck  # TypeScript check
npm run build      # production build into dist/
npm run preview    # serve the built app
```

## Connect the real backend

`.env.local`:

```
VITE_API_MODE=real
VITE_API_BASE=/api       # proxied to http://localhost:3000, see vite.config.ts
```

Then implement the REST endpoints listed in `docs/API_CONTRACT.md`; the UI needs no
changes. Each endpoint maps to an existing view or stored procedure, and the
PostgreSQL error message must be returned as `{ "message": "..." }` so the UI can
display it verbatim.

## What is inside

```
docs/API_CONTRACT.md        endpoint <-> SQL object contract for the backend team
docs/SCREENS_AND_SQL.md     screen-by-screen navigation, SQL objects and CRUD map (report section 7)
src/api/client.ts           the only interface pages use; mock and HTTP implementations satisfy it
src/api/mock/               in-memory database + rules mirroring the triggers/procedures
src/api/http.ts             REST client for the real backend
src/constants.ts            enum strings copied from the CHECK constraints (case sensitive)
src/pages/                  screens grouped by role
src/layout/                 role-filtered navigation shell
src/types.ts                domain types mapped 1:1 to the tables
```

## Roles

| Role | Screens |
| --- | --- |
| Administrator | customers, sales representatives, assignments, products & warehouses, reports |
| Sales Representative | my customers, product catalogue, book order, my orders |
| Order Processing & Warehouse | pending orders, confirm/reject, batch allocation, dispatch, delivery status, inventory |
| Returns Processing | returns register, record return, condition capture, approve/reject, restock status |

Sign-in is a role selector (the database models customers, representatives, products
and transactions, not application users — role-based access is handled by the
application layer, as stated in the report). Sales Representatives sign in as an
existing `sales_representative` record, which drives "my customers" and "my orders".
