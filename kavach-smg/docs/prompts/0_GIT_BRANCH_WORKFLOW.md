CheckMitra: Zero-Conflict Parallel Git & Antigravity Workflow

1. Branch Names (Exact Match to docs/7_PARALLEL_BUILD_AND_DEMO.md)

• main — Production/Demo-ready code ONLY. Merge dev -> main only when the full 5-step demo works.
• dev — Integration branch where all 4 members open PRs and merge daily/per-stage.
• feature/core — Member 1 (Lead: Skeleton, DB, Shared Shell, Auth/Users/Posts/Assignments)
• feature/admin — Member 2 (Admin GIS UI + Dashboard/Rules/Cases APIs)
• feature/field — Member 3 (Field Mobile UI + Offline Sync + Inspections/Evidence/Vehicles/OCR APIs)
• feature/checking — Member 4 (Checking UI + Extras UI + Seed + QR/Geo/Poller/Visits/Tips/Alerts APIs)

1. Strict File Ownership Matrix (NEVER Edit Outside Your Row!)

If Google Antigravity attempts to edit a file not listed in your row, REJECT that file diff immediately. Only Member 1 may touch types.ts, schema.prisma, app.ts, App.tsx, or package.json.

Member Branch ONLY Allowed to Edit These Exact Paths
1 (Lead)
 feature/core GEMINI.md, .gitignore, docs/**, server/package.json, server/tsconfig.json, server/.env.example, server/prisma/schema.prisma, server/prisma/guards.sql, server/src/{index,app,db,env}.ts, server/src/shared/types.ts, server/src/middleware/{auth,duty,error}.ts, server/src/services/{audit,storage,socket,touch}.ts, server/src/routes/{auth,users,checkposts,assignments}.ts, client/package.json, client/vite.config.ts, client/index.html, client/src/{main,App}.tsx, client/src/shared/**, client/src/components/ui/**(+ Stage 0 stubs ONLY before branching)
2 (Admin)
 feature/admin server/src/routes/{dashboard,rules,cases}.ts, client/src/admin/**
3 (Field)
 feature/field server/src/routes/{inspections,evidence,vehicles,ocr}.ts, client/src/field/**
4 (Checking)
 feature/checking server/prisma/seed.ts, server/src/services/{qr,geo}.ts, server/src/jobs/inactivePoller.ts, server/src/routes/{visits,tips,alerts}.ts, client/src/checking/**, client/src/extras/**

1. Exact Git Commands & Sequence

Step A: Stage 0 (Member 1 ONLY — Before Anyone Branches!)

Member 1 completes Stage 0 (packages, configs, types.ts, app.ts mounting all route routers, App.tsx, working stubs for every route/component including TipModal({checkpost_id?, onClose}) and TipsInbox()), pushes to main, and creates dev:
bash
git checkout main
git push origin main
git checkout -b dev
git push -u origin dev
Use code with caution.

Step B: Branch Setup (Each Member Runs Once After Stage 0 Is on dev)

Replace feature/field with your exact branch (feature/core, feature/admin, feature/field, feature/checking):
bash
git fetch
git checkout -b feature/field origin/dev
git push -u origin feature/field
Use code with caution.

Step C: Safe Commit & Daily Sync (Zero Merge Conflicts)

Stage ONLY your owned paths (never run git add . blindly), pull origin/dev, and push:
bash
git status

# Stage only your owned folders/files, commit, then sync

git fetch
git merge origin/dev
git push
Use code with caution.
Open small PRs from feature/* -> dev at the end of each stage.
