# Parallel build and demo

## Stage 0 (Member 1, merge before anyone branches)

Create the whole tree below, both package.json files with ALL dependencies, configs, types.ts, App.tsx and app.ts with every route, and a working stub for every page and router. Replaces the earlier JavaScript skeleton.

## Folders and owners ([n] = member)

```
GEMINI.md, .gitignore, docs/                                  [1]
server/package.json, tsconfig.json, .env.example              [1]
server/prisma/schema.prisma, guards.sql                       [1]
server/prisma/seed.ts                                         [4]
server/src/index.ts, app.ts, db.ts, env.ts                    [1]
server/src/shared/types.ts                                    [1]
server/src/middleware/{auth,duty,error}.ts                    [1]
server/src/services/{audit,storage,socket,touch}.ts           [1]
server/src/services/{qr,geo}.ts                               [4]
server/src/jobs/inactivePoller.ts                             [4]
server/src/routes/{auth,users,checkposts,assignments}.ts      [1]
server/src/routes/{dashboard,rules,cases}.ts                  [2]
server/src/routes/{inspections,evidence,vehicles,ocr}.ts      [3]
server/src/routes/{visits,tips,alerts}.ts                     [4]
client/package.json, vite.config.ts, index.html               [1]
client/src/main.tsx, App.tsx, shared/, components/ui/         [1]
client/src/admin/                                             [2]
client/src/field/ (including offline/queue.ts, sync.ts)       [3]
client/src/checking/, extras/                                 [4]
```

| Member | Branch | Work | Must deliver first |
| --- | --- | --- | --- |
| 1 Lead | feature/core | Setup, database, login, roles, posts, assignments, shared code, merging | Skeleton, schema, login |
| 2 Admin | feature/admin | Map, rules, cases, dashboard, reports | Map and post form |
| 3 Field | feature/field | Inspection, photo, history, OCR, offline sync | Save and seize a vehicle |
| 4 Checking | feature/checking | QR, visits, inactive timer, alerts, tips, seed, testing | Seed data and timer |

Stub contracts: extras exports `TipModal({checkpost_id?, onClose})` and `TipsInbox()`.

## Git flow

Member 1 pushes the skeleton to main, then:

```
git checkout main
git checkout -b dev
git push -u origin dev
```

Each member, once (change the branch name):

```
git fetch
git checkout -b feature/field origin/dev
git push -u origin feature/field
```

Daily, after committing your work:

```
git fetch
git merge origin/dev
git push
```

- Pull requests go from feature/* into dev, small, at least once a day.
- No direct pushes to dev or main after the skeleton.
- Merge dev into main only when the demo flow works.
- Only Member 1 edits types.ts, schema.prisma and package files. Ask for changes.
- Tell each Antigravity agent its member number and allowed files.

## Stages

**1 Foundation**

- [ ] db push, guards.sql and seed succeed
- [ ] All 4 logins work; wrong role gets 403
- [ ] DELETE on any table fails in SQL

**2 Core flow**

- [ ] New post appears on map; officer assigned and checked in
- [ ] Clear check saves with 4 fields
- [ ] Seizure without driver_name, reason or photo is rejected
- [ ] seizure:new reaches admin

**3 Oversight**

- [ ] History returns no personal data
- [ ] 1-minute timer makes exactly one alert per inactive period
- [ ] QR older than 2 minutes and distance over 150 m are rejected
- [ ] Tip leaves no user ID in tips, evidence or audit_logs

**4 Extras**

- [ ] Offline record syncs once, with no duplicate
- [ ] GPS denied sets gps_missing_flag
- [ ] OCR failure still allows typing
- [ ] Reports export

**5 Rehearsal (no new features)**

- [ ] Type-check and build pass
- [ ] Full script run 3 times on the real devices
- [ ] Backup screen recording

## Before the demo

Demo database only, from /server with DEMO_MODE=true: `npx prisma db push --force-reset`, then guards.sql, then seed. This erases everything.
Devices: admin laptop, field phone (field_ayanur), second field screen (field_agumbe, checked in), checking phone. All on one network over HTTPS; allow camera and location.

## 3-minute script

| Time | Action | Say |
| --- | --- | --- |
| 0:00 | Admin: show map. Add "Demo Post (Venue)" with "Use my location"; assign field_ayanur and checking_dysp | "Officers and posts are mapped in seconds." |
| 0:30 | field_ayanur checks in, records a seizure of a test vehicle with cash and photo; admin toast appears | "The district office sees it immediately." |
| 1:00 | field_agumbe enters KA14MA4821; lookout banner appears | "Another post is warned without seeing passenger data." |
| 1:20 | Admin sets inactive_minutes to 1 | "For demonstration, 30 minutes becomes 1." |
| 1:40 | Checking phone shows Bhadravathi inactive | "No update raises one alert. It may be poor network, so an officer verifies." |
| 2:00 | Field shows QR; checking fills checklist, scans, submits; admin sees visit | "The QR changes every minute and location is checked." |
| 2:40 | Set timer back to 30; close | "The system flags. Authorised officers decide." |

If GPS indoors is poor, set QR_MAX_DISTANCE_M higher for the demo and SAY SO to the judges.
