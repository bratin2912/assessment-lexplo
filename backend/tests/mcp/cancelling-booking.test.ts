
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "@jest/globals";
import { randomUUID } from "node:crypto";

import { prisma } from "../../src/database/prisma.js";
import {
  createBooking,
  cancelBooking,
} from "../../src/bookings/booking.service.js";
import type { TenantContext } from "../../src/tenants/tenant.types.js";

describe("Cancel restaurant booking", () => {
  const schemaName = "restaurant_a";
  const tableId = randomUUID();
  const tableNumber = Math.floor(Math.random() * 8000) + 1000;

  const tenant: TenantContext = {
    tenantId: "",
    name: "Restaurant A",
    schemaName,
  };

  let bookingId: string;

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

    const booking = await createBooking(tenant, {
      table_id: tableId,
      guest_name: "Cancellation Test Guest",
      party_size: 2,
      starts_at: "2099-08-15T18:00:00.000Z",
    });

    if (!booking) {
      throw new Error("Failed to create test booking");
    }

    bookingId = booking.booking_id;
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

  it("cancels an existing confirmed booking", async () => {
    const result = await cancelBooking(tenant, bookingId);

    expect(result).toEqual({
      booking_id: bookingId,
      status: "cancelled",
    });

    const persisted = await prisma.$queryRaw<
      Array<{ booking_id: string; status: string }>
    >`
      SELECT booking_id, status
      FROM restaurant_a.bookings
      WHERE booking_id = ${bookingId}::uuid
    `;

    expect(persisted).toHaveLength(1);
    expect(persisted[0]).toEqual({
      booking_id: bookingId,
      status: "cancelled",
    });
  });

  it("does not cancel an already-cancelled booking again", async () => {
    const result = await cancelBooking(tenant, bookingId);

    expect(result).toBeNull();
  });

  it("returns null for a non-existent booking", async () => {
    const result = await cancelBooking(tenant, randomUUID());

    expect(result).toBeNull();
  });
});
