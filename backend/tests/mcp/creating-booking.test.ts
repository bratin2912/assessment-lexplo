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

describe("Create restaurant booking", () => {
  const schemaName = "restaurant_a";
  const tableId = randomUUID();
  const tableNumber = Math.floor(Math.random() * 900000) + 10000;
  const testDate = "2099-07-15";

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

  it("creates and persists a booking successfully", async () => {
    const input = {
      table_id: tableId,
      guest_name: "Creating Booking Test",
      party_size: 2,
      starts_at: `${testDate}T18:00:00.000Z`,
    };

    const result = await createBooking(tenant, input);

    expect(result).not.toBeNull();
    expect(result?.booking_id).toBeDefined();
    expect(result?.starts_at).toBeInstanceOf(Date);
    expect(result?.ends_at).toBeInstanceOf(Date);

    expect(
      result!.ends_at.getTime() - result!.starts_at.getTime(),
    ).toBe(2 * 60 * 60 * 1000);

    const persisted = await prisma.$queryRaw<
      Array<{
        booking_id: string;
        guest_name: string;
        party_size: number;
        status: string;
      }>
    >`
      SELECT booking_id, guest_name, party_size, status
      FROM restaurant_a.bookings
      WHERE booking_id = ${result!.booking_id}::uuid
    `;

    expect(persisted).toHaveLength(1);
    expect(persisted[0]).toMatchObject({
      booking_id: result!.booking_id,
      guest_name: "Creating Booking Test",
      party_size: 2,
      status: "confirmed",
    });
  });

  it("rejects a booking when party size exceeds table capacity", async () => {
    const result = await createBooking(tenant, {
      table_id: tableId,
      guest_name: "Capacity Test",
      party_size: 5,
      starts_at: `${testDate}T22:00:00.000Z`,
    });

    expect(result).toBeNull();
  });

  it("rejects an overlapping booking for the same table", async () => {
    await createBooking(tenant, {
      table_id: tableId,
      guest_name: "Overlap Test Original",
      party_size: 2,
      starts_at: `${testDate}T22:00:00.000Z`,
    });

    await expect(
      createBooking(tenant, {
        table_id: tableId,
        guest_name: "Overlap Test Duplicate",
        party_size: 2,
        starts_at: `${testDate}T23:00:00.000Z`,
      }),
    ).rejects.toThrow();
  });

  it("returns null when the requested table does not exist", async () => {
    const result = await createBooking(tenant, {
      table_id: randomUUID(),
      guest_name: "Missing Table Test",
      party_size: 2,
      starts_at: `${testDate}T22:00:00.000Z`,
    });

    expect(result).toBeNull();
  });
});
