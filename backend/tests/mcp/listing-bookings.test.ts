import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import { randomUUID } from "node:crypto";

import { prisma } from "../../src/database/prisma.js";
import { listBookings } from "../../src/bookings/booking.service.js";

describe("List restaurant bookings", () => {
    const schemaName = "restaurant_b";
    const testDate = "2099-06-15";
    const bookingId1 = randomUUID();
    const bookingId2 = randomUUID();
    const tableId = randomUUID();
    const tableNumber = Math.floor(Math.random() * 900000) + 10000;

    let tenant: {
        tenantId: string;
        name: string;
        schemaName: string;
    };

    beforeAll(async () => {
        const registeredTenant = await prisma.tenant.findUnique({
            where: { schemaName },
        });

        if (!registeredTenant) {
            throw new Error(`Tenant ${schemaName} does not exist`);
        }

        tenant = {
            tenantId: registeredTenant.tenantId,
            name: registeredTenant.name,
            schemaName: registeredTenant.schemaName,
        };

        await prisma.$executeRawUnsafe(
            `INSERT INTO "${schemaName}".restaurant_tables
        (table_id, table_number, capacity, is_active)
       VALUES ($1, $2, 4, true)`,
            tableId,
            tableNumber,
        );

        await prisma.$executeRawUnsafe(
            `INSERT INTO "${schemaName}".bookings
        (booking_id, table_id, guest_name, party_size, starts_at, ends_at, status)
       VALUES
        ($1, $3, 'Listing Test Guest 1', 2, $4, $5, 'confirmed'),
        ($2, $3, 'Listing Test Guest 2', 3, $6, $7, 'confirmed')`,
            bookingId1,
            bookingId2,
            tableId,
            new Date(`${testDate}T18:00:00.000Z`),
            new Date(`${testDate}T20:00:00.000Z`),
            new Date(`${testDate}T20:00:00.000Z`),
            new Date(`${testDate}T22:00:00.000Z`),
        );
    });

      afterAll(async () => {
        await prisma.$executeRaw`
          DELETE FROM restaurant_b.bookings
          WHERE booking_id IN (${bookingId1}::uuid, ${bookingId2}::uuid)
        `;

        await prisma.$executeRaw`
          DELETE FROM restaurant_b.restaurant_tables
          WHERE table_id = ${tableId}::uuid
        `;

        await prisma.$disconnect();
      });

    it("returns bookings for the requested date in start-time order", async () => {
        const bookings = await listBookings(tenant, testDate);

        const testBookings = bookings.filter(
            (booking) =>
                booking.booking_id === bookingId1 ||
                booking.booking_id === bookingId2,
        );

        expect(testBookings).toHaveLength(2);

        expect(testBookings[0]).toMatchObject({
            booking_id: bookingId1,
            table_id: tableId,
            table_number: tableNumber,
            guest_name: "Listing Test Guest 1",
            party_size: 2,
            status: "confirmed",
        });

        expect(testBookings[1]).toMatchObject({
            booking_id: bookingId2,
            table_id: tableId,
            table_number: tableNumber,
            guest_name: "Listing Test Guest 2",
            party_size: 3,
            status: "confirmed",
        });
    });

    it("returns an empty result when the requested date has no bookings", async () => {
        const bookings = await listBookings(tenant, "2099-06-16");

        expect(bookings).toEqual([]);
    });
});
