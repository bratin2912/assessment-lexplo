import "dotenv/config";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { prisma } from "../src/database/prisma.js";
import { provisionTenant } from "../src/tenants/tenant-provisioning.service.js";

const backendRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const restaurants = [
  {
    name: "Restaurant A",
    schemaName: "restaurant_a",
    token: process.env.RESTAURANT_A_TOKEN,
    tables: [
      { number: 1, capacity: 4 },
      { number: 2, capacity: 6 },
      { number: 3, capacity: 2 },
    ],
    bookings: [
      {
        id: "a1000000-0000-4000-8000-000000000001",
        tableNumber: 1,
        guestName: "Aarav Sharma",
        partySize: 2,
        hour: 18,
      },
      {
        id: "a1000000-0000-4000-8000-000000000002",
        tableNumber: 1,
        guestName: "Priya Das",
        partySize: 3,
        hour: 20,
      },
      {
        id: "a1000000-0000-4000-8000-000000000003",
        tableNumber: 2,
        guestName: "Rohan Sen",
        partySize: 4,
        hour: 19,
      },
    ],
  },
  {
    name: "Restaurant B",
    schemaName: "restaurant_b",
    token: process.env.RESTAURANT_B_TOKEN,
    tables: [
      { number: 1, capacity: 4 },
      { number: 2, capacity: 6 },
      { number: 3, capacity: 2 },
    ],
    bookings: [
      {
        id: "b2000000-0000-4000-8000-000000000001",
        tableNumber: 1,
        guestName: "Ananya Roy",
        partySize: 2,
        hour: 18,
      },
      {
        id: "b2000000-0000-4000-8000-000000000002",
        tableNumber: 2,
        guestName: "Ishita Bose",
        partySize: 4,
        hour: 19,
      },
      {
        id: "b2000000-0000-4000-8000-000000000003",
        tableNumber: 1,
        guestName: "Kabir Ghosh",
        partySize: 3,
        hour: 20,
      },
    ],
  },
] as const;

function validateConfiguration() {
  for (const restaurant of restaurants) {
    if (!restaurant.token || restaurant.token.length < 32) {
      throw new Error(
        `${restaurant.name}: token must be configured in .env and contain at least 32 characters.`,
      );
    }

    if (!/^[a-z][a-z0-9_]{0,62}$/.test(restaurant.schemaName)) {
      throw new Error(`Invalid schema name: ${restaurant.schemaName}`);
    }
  }

  if (restaurants[0].token === restaurants[1].token) {
    throw new Error("Restaurant tokens must be different.");
  }
}

// Seed bookings for tomorrow so test data is not already in the past.
function getSeedDate(): Date {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(0, 0, 0, 0);
  return date;
}

function getLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getBookingStart(seedDate: Date, hour: number): Date {
  const startsAt = new Date(seedDate);
  startsAt.setHours(hour, 0, 0, 0);
  return startsAt;
}

async function seedTables(
  schemaName: string,
  tables: readonly { number: number; capacity: number }[],
) {
  const tableIds = new Map<number, string>();

  for (const table of tables) {
    const rows = await prisma.$queryRawUnsafe<
      Array<{ table_id: string; table_number: number }>
    >(
      `
        INSERT INTO "${schemaName}"."restaurant_tables"
          ("table_id", "table_number", "capacity", "is_active")
        VALUES (gen_random_uuid(), $1, $2, TRUE)
        ON CONFLICT ("table_number")
        DO UPDATE SET
          "capacity" = EXCLUDED."capacity",
          "is_active" = TRUE
        RETURNING "table_id", "table_number"
      `,
      table.number,
      table.capacity,
    );

    tableIds.set(rows[0].table_number, rows[0].table_id);
  }

  return tableIds;
}

async function seedBookings(
  schemaName: string,
  tableIds: Map<number, string>,
  bookings: typeof restaurants[number]["bookings"],
  seedDate: Date,
) {
  for (const booking of bookings) {
    const tableId = tableIds.get(booking.tableNumber);

    if (!tableId) {
      throw new Error(
        `Table ${booking.tableNumber} not found in ${schemaName}`,
      );
    }

    const startsAt = getBookingStart(seedDate, booking.hour);
    const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);

    await prisma.$executeRawUnsafe(
      `
        INSERT INTO "${schemaName}"."bookings"
          (
            "booking_id",
            "table_id",
            "guest_name",
            "party_size",
            "starts_at",
            "ends_at",
            "status"
          )
        VALUES ($1, $2, $3, $4, $5, $6, 'confirmed')
        ON CONFLICT ("booking_id")
        DO UPDATE SET
          "table_id" = EXCLUDED."table_id",
          "guest_name" = EXCLUDED."guest_name",
          "party_size" = EXCLUDED."party_size",
          "starts_at" = EXCLUDED."starts_at",
          "ends_at" = EXCLUDED."ends_at",
          "status" = EXCLUDED."status"
      `,
      booking.id,
      tableId,
      booking.guestName,
      booking.partySize,
      startsAt,
      endsAt,
    );
  }
}

async function main() {
  validateConfiguration();

  const seedDate = getSeedDate();
  const testDate = getLocalDateString(seedDate);

  console.log("\n========== RESTAURANT SETUP ==========\n");

  // 1. Provision tenants.
  for (const restaurant of restaurants) {
    const tenant = await provisionTenant({
      name: restaurant.name,
      schemaName: restaurant.schemaName,
      token: restaurant.token!,
    });

    console.log(`Provisioned: ${tenant.name} (${restaurant.schemaName})`);
  }

  // 2. Apply tenant migrations.
  console.log("\nApplying tenant migrations...\n");

  execFileSync("npm", ["run", "tenants:migrate"], {
    cwd: backendRoot,
    stdio: "inherit",
    env: process.env,
  });

  // 3. Seed restaurant tables and bookings.
  console.log("\nInserting sample data...\n");

  for (const restaurant of restaurants) {
    const tableIds = await seedTables(
      restaurant.schemaName,
      restaurant.tables,
    );

    await seedBookings(
      restaurant.schemaName,
      tableIds,
      restaurant.bookings,
      seedDate,
    );

    console.log(
      `${restaurant.name}: ${restaurant.tables.length} tables, ${restaurant.bookings.length} bookings`,
    );
  }

  // 4. Print credentials and test information.
  console.log("\n========== TEST INFORMATION ==========\n");
  console.log(`Booking date: ${testDate}`);
  console.log("Expected bookings per restaurant: 3");
  console.log("Available table for create_booking: Table 3");

  for (const restaurant of restaurants) {
    console.log(`\n${restaurant.name}`);
    console.log(`Schema: ${restaurant.schemaName}`);
    console.log(`Token: ${restaurant.token}`);
  }

  console.log("\nRestaurant setup completed successfully.\n");
}

main()
  .catch((error) => {
    console.error("\nRestaurant setup failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
