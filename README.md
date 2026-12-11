# Sales & Distribution Order Management System — Front End

CS 341 Database Systems. React application for the PostgreSQL schema in
`01_schema_dbdesigner.sql` and `02_constraints_triggers_procedures.sql`
(kept with the project deliverables, not in this folder).

## Run with PostgreSQL (Full Stack)

### 1. Database setup (PostgreSQL 14+)
```bash
createdb sales_distribution
psql -d sales_distribution -v ON_ERROR_STOP=1 -f docs/sql/01_schema_dbdesigner.sql
psql -d sales_distribution -v ON_ERROR_STOP=1 -f docs/sql/02_constraints_triggers_procedures.sql
psql -d sales_distribution -v ON_ERROR_STOP=1 -f docs/sql/03_seed_data.sql
```

### 2. Start the Express backend (`http://localhost:3000`)
Copy `server/.env.example` to `server/.env` and set your PostgreSQL credentials, then run:
```bash
cd server
npm install
npm start
```
Verify at `http://localhost:3000/api/health`.

### 3. Start the React frontend (`http://localhost:5173`)
Create `.env.local` in the project root:
```env
VITE_API_MODE=real
VITE_API_BASE=/api
```
Then run:
```bash
npm install
npm run dev
```

*(Omit `.env.local` or set `VITE_API_MODE=mock` to run the UI standalone against the in-memory mock.)*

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
