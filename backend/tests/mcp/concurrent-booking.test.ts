
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "@jest/globals";
import { randomUUID } from "node:crypto";

import { prisma } from "../../src/database/prisma.js";
import { createBooking } from "../../src/bookings/booking.service.js";
import type { TenantContext } from "../../src/tenants/tenant.types.js";

describe("Concurrent restaurant bookings", () => {
  const schemaName = "restaurant_a";
  const tableId = randomUUID();
  const tableNumber = Math.floor(Math.random() * 900000) + 10000;
  const bookingTime = "2099-09-15T18:00:00.000Z";

  const tenant: TenantContext = {
    tenantId: "",
    name: "Restaurant A",
    schemaName,
  };

  beforeAll(async () => {
    const registeredTenant = await prisma.tenant.findUnique({
      where: { schemaName },
    });

    if (!registeredTenant) {
      throw new Error(`Tenant ${schemaName} does not exist`);
    }

    tenant.tenantId = registeredTenant.tenantId;

    await prisma.$executeRaw`
      INSERT INTO restaurant_a.restaurant_tables
        (table_id, table_number, capacity, is_active)
      VALUES
        (${tableId}::uuid, ${tableNumber}, 4, true)
    `;
  });

  afterAll(async () => {
    await prisma.$executeRaw`
      DELETE FROM restaurant_a.bookings
      WHERE table_id = ${tableId}::uuid
    `;

    await prisma.$executeRaw`
      DELETE FROM restaurant_a.restaurant_tables
      WHERE table_id = ${tableId}::uuid
    `;

    await prisma.$disconnect();
  });

  it("allows only one booking when two requests target the same table and time", async () => {
    const requests = [
      createBooking(tenant, {
        table_id: tableId,
        guest_name: "Concurrent Guest A",
        party_size: 2,
        starts_at: bookingTime,
      }),

      createBooking(tenant, {
        table_id: tableId,
        guest_name: "Concurrent Guest B",
        party_size: 2,
        starts_at: bookingTime,
      }),
    ];

    const results = await Promise.allSettled(requests);

    const successful = results.filter(
      (result) =>
        result.status === "fulfilled" && result.value !== null,
    );

    const rejected = results.filter(
      (result) => result.status === "rejected",
    );

    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const persistedBookings = await prisma.$queryRaw<
      Array<{
        booking_id: string;
        guest_name: string;
        starts_at: Date;
        ends_at: Date;
        status: string;
      }>
    >`
      SELECT
        booking_id,
        guest_name,
        starts_at,
        ends_at,
        status
      FROM restaurant_a.bookings
      WHERE table_id = ${tableId}::uuid
    `;

    expect(persistedBookings).toHaveLength(1);
    expect(persistedBookings[0]?.status).toBe("confirmed");

    console.log("Concurrent booking results:", {
      successfulRequests: successful.length,
      rejectedRequests: rejected.length,
      persistedBooking: persistedBookings[0],
    });
  });
});
