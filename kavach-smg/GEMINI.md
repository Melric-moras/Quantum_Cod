# CheckMitra: Shivamogga District Election Check Post GIS Monitoring System

## Read order

This file, then docs/2 to docs/7. If documents conflict, stop and ask. Never invent a table, column, route or event.

## Stack (locked)

- client: React 18, Vite 6, TypeScript, Tailwind 3, shadcn/ui, react-leaflet 4, leaflet 1.9, socket.io-client 4, idb 8, html5-qrcode, qrcode.react, @vitejs/plugin-basic-ssl 1
- server: Node 20+, Express 4, TypeScript, tsx, Socket.IO 4, Prisma 6, zod 3, jsonwebtoken 9, bcryptjs, multer, sharp, @google/genai, @supabase/supabase-js 2
- Database: Supabase PostgreSQL. Files: local /uploads (default) or private Supabase bucket "evidence"
- OCR: model from env GEMINI_MODEL (default gemini-3.5-flash-lite)
- Commit package-lock.json. Do not upgrade major versions.

## Monorepo

```
/GEMINI.md
/docs
/server/prisma/{schema.prisma,guards.sql,seed.ts}
/server/src/{index.ts,app.ts,db.ts,env.ts}
/server/src/{middleware,routes,services,jobs,shared}
/server/uploads            (gitignored)
/client/src/{main.tsx,App.tsx}
/client/src/{shared,admin,field,checking,extras,components/ui}
```

File ownership per member is in docs/7. Edit only your own files.

## Networking (no CORS problems)

- Server mounts every route under /api. The client calls relative URLs only.
- vite.config.ts proxies /api, /files and /socket.io (ws: true) to <http://localhost:4000>.
- Server CORS allows only env CLIENT_ORIGIN.
- Phones need HTTPS for camera and GPS: run `vite --host` with the basic-ssl plugin.

## Coding laws

1. Payload keys are snake_case and identical in database, DTOs and client state. No camelCase mapping.
2. DTOs live only in server/src/shared/types.ts. Client uses `import type` from "@shared/types".
3. RBAC and post scoping are enforced in backend middleware. UI hiding is not security.
4. Validate every body with zod. Unknown keys are rejected.
5. AI output and rule thresholds only raise advisory flags. An authorised human confirms every hold, seizure or violation.
6. Cross-post lookups return no name, phone, licence, ID number, address, owner or cash amount.
7. No DELETE SQL or DELETE routes. Use is_active=false or a status change.
8. audit_logs is append-only. Every write is audited EXCEPT anything from POST /tips.
9. Store TIMESTAMPTZ in UTC. Send ISO 8601 with Z. Display with timeZone "Asia/Kolkata".
10. Server time is authoritative. device_time is kept for offline records.
11. Never log request bodies, tokens or IP addresses.
12. Use test data only. Never commit .env.

## server/.env.example

```
DATABASE_URL="postgresql://postgres.REF:PASSWORD@POOLER_HOST:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.REF:PASSWORD@POOLER_HOST:5432/postgres"
PORT=4000
CLIENT_ORIGIN=https://localhost:5173
JWT_SECRET=
QR_SECRET=
FILE_URL_SECRET=
SEED_PASSWORD=
DEMO_MODE=false
STORAGE_DRIVER=local
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
QR_MAX_DISTANCE_M=150
CHECKIN_MAX_DISTANCE_M=500
POLL_SECONDS=15
```

Copy the real connection strings from the Supabase "Connect" button and use the postgres user.

## Setup

```
cd server && npm install && npx prisma db push
npx prisma db execute --file prisma/guards.sql --schema prisma/schema.prisma
npx tsx prisma/seed.ts && npm run dev
cd ../client && npm install && npm run dev
```
