// Stub for Stage 0 — Member 4 implements full seed script in Stage 1
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();

async function main() {
  console.log('Seed stub — implement from docs/6_SHIVAMOGGA_SEED_DATA.md');
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
