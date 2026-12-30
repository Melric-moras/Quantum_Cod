import 'dotenv/config';
import { PrismaClient, type Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

interface SeedOfficial {
  full_name: string;
  role: Role;
  rank: string;
  badge_no: string;
  email: string;
  password: string;
  station_name: string;
  phone: string;
  is_active: boolean;
}

const DEMO_PASSWORD = 'Demo@2026';

const OFFICIALS: SeedOfficial[] = [
  // 2 Admins (Active)
  {
    full_name: 'Dr. Arun Kumar IPS',
    role: 'admin',
    rank: 'SP / Admin',
    badge_no: 'SMG-ADM-01',
    email: 'sp.command@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'District Command',
    phone: '08182-220100',
    is_active: true,
  },
  {
    full_name: 'Kavitha Rao IAS',
    role: 'admin',
    rank: 'SP / Admin',
    badge_no: 'SMG-ADM-02',
    email: 'deo.election@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'District Command',
    phone: '08182-220101',
    is_active: true,
  },
  // 3 Checking Officers (Active: 2 DySP, 1 PSI)
  {
    full_name: 'Mahesh Gowda',
    role: 'checking',
    rank: 'DySP',
    badge_no: 'SMG-CHK-01',
    email: 'dysp.hq@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Tunga Nagar PS',
    phone: '9448001101',
    is_active: true,
  },
  {
    full_name: 'Shashikala Shetty',
    role: 'checking',
    rank: 'DySP',
    badge_no: 'SMG-CHK-02',
    email: 'dysp.sagara@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Sagara Rural PS',
    phone: '9448001102',
    is_active: true,
  },
  {
    full_name: 'Raghavendra Nayak',
    role: 'checking',
    rank: 'PSI',
    badge_no: 'SMG-CHK-03',
    email: 'psi.squad@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Thirthahalli PS',
    phone: '9448001103',
    is_active: true,
  },
  // 10 Field Officers (8 Active, 2 Inactive)
  {
    full_name: 'Manjunath Hegde',
    role: 'field',
    rank: 'Sub Inspector (SI)',
    badge_no: 'SMG-201',
    email: 'manjunath.hegde@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Thirthahalli PS',
    phone: '9448002201',
    is_active: true,
  },
  {
    full_name: 'Rekha Patil',
    role: 'field',
    rank: 'Sub Inspector (SI)',
    badge_no: 'SMG-202',
    email: 'rekha.patil@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Kumsi PS',
    phone: '9448002202',
    is_active: true,
  },
  {
    full_name: 'Naveen Kulkarni',
    role: 'field',
    rank: 'Assistant Sub Inspector (ASI)',
    badge_no: 'SMG-203',
    email: 'naveen.kulkarni@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Bhadravathi Old Town PS',
    phone: '9448002203',
    is_active: true,
  },
  {
    full_name: 'Basavarajappa M',
    role: 'field',
    rank: 'Head Constable',
    badge_no: 'SMG-204',
    email: 'basavarajappa.m@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Soraba PS',
    phone: '9448002204',
    is_active: true,
  },
  {
    full_name: 'Deepika Naik',
    role: 'field',
    rank: 'Women Constable',
    badge_no: 'SMG-205',
    email: 'deepika.naik@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Shikaripura PS',
    phone: '9448002205',
    is_active: true,
  },
  {
    full_name: 'Suresh Babu K',
    role: 'field',
    rank: 'Excise Officer',
    badge_no: 'SMG-206',
    email: 'suresh.babu@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Hosanagara PS',
    phone: '9448002206',
    is_active: true,
  },
  {
    full_name: 'Anandamurthy S',
    role: 'field',
    rank: 'Revenue Inspector (RI)',
    badge_no: 'SMG-207',
    email: 'anandamurthy.s@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Tunga Nagar PS',
    phone: '9448002207',
    is_active: true,
  },
  {
    full_name: 'Chethan Kumar R',
    role: 'field',
    rank: 'Communication Officer',
    badge_no: 'SMG-208',
    email: 'chethan.kumar@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Sagara Rural PS',
    phone: '9448002208',
    is_active: true,
  },
  {
    full_name: 'Girish Alva',
    role: 'field',
    rank: 'Head Constable',
    badge_no: 'SMG-209',
    email: 'girish.alva@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Kumsi PS',
    phone: '9448002209',
    is_active: false,
  },
  {
    full_name: 'Sunitha Bhat',
    role: 'field',
    rank: 'Women Constable',
    badge_no: 'SMG-210',
    email: 'sunitha.bhat@smgpolice.gov.in',
    password: DEMO_PASSWORD,
    station_name: 'Bhadravathi Old Town PS',
    phone: '9448002210',
    is_active: false,
  },
];

async function main() {
  const officialEmails = new Set(OFFICIALS.map((o) => o.email.toLowerCase()));
  const officialLoginIds = new Set(OFFICIALS.map((o) => o.badge_no.toUpperCase()));

  // Soft-deactivate legacy dummy accounts without emails (NEVER SQL DELETE)
  const legacyUsers = await prisma.users.findMany({
    where: {
      email: null,
    },
    select: { user_id: true, login_id: true, full_name: true },
  });

  let legacyDeactivated = 0;
  for (const legacy of legacyUsers) {
    if (officialLoginIds.has(legacy.login_id.toUpperCase())) continue;
    const slug = legacy.login_id.toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
    const fallbackEmail = `${slug}@legacy.smgpolice.gov.in`;
    if (officialEmails.has(fallbackEmail)) continue;

    await prisma.users.update({
      where: { user_id: legacy.user_id },
      data: {
        email: fallbackEmail,
        is_active: false,
      },
    });
    legacyDeactivated += 1;
  }

  let upserted = 0;
  for (const off of OFFICIALS) {
    const emailLower = off.email.toLowerCase();
    const password_hash = await bcrypt.hash(off.password, 10);

    const existing = await prisma.users.findFirst({
      where: {
        OR: [
          { email: { equals: emailLower, mode: 'insensitive' } },
          { login_id: { equals: off.badge_no, mode: 'insensitive' } },
        ],
      },
      select: { user_id: true },
    });

    if (existing) {
      await prisma.users.update({
        where: { user_id: existing.user_id },
        data: {
          full_name: off.full_name,
          email: emailLower,
          role: off.role,
          rank: off.rank,
          badge_no: off.badge_no,
          login_id: off.badge_no,
          station_name: off.station_name,
          phone: off.phone,
          password_hash,
          is_active: off.is_active,
        },
      });
    } else {
      await prisma.users.create({
        data: {
          full_name: off.full_name,
          email: emailLower,
          role: off.role,
          rank: off.rank,
          badge_no: off.badge_no,
          login_id: off.badge_no,
          station_name: off.station_name,
          phone: off.phone,
          password_hash,
          is_active: off.is_active,
        },
      });
    }
    upserted += 1;
  }

  const activeCount = OFFICIALS.filter((o) => o.is_active).length;
  const inactiveCount = OFFICIALS.length - activeCount;
  console.log(
    `Seeded ${upserted} Shivamogga officials (${activeCount} active, ${inactiveCount} inactive). Legacy dummy users deactivated: ${legacyDeactivated}.`
  );
}

main()
  .catch((err) => {
    console.error('seedOfficials failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
