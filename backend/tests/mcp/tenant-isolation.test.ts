import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import { createMcpExpressApp } from "@modelcontextprotocol/express";
import { randomInt, randomUUID } from "node:crypto";
import { createServer } from "node:http";

import { createTokenAuth } from "../../src/auth/token-auth.js";
import { prisma } from "../../src/database/prisma.js";
import { handleMcpRequest } from "../../src/server.js";

describe("MCP tenant isolation", () => {
  const date = "2099-06-20";
  const startsAt = `${date}T18:00:00.000Z`;
  const app = createMcpExpressApp();
  app.post("/mcp", createTokenAuth, async (req, res) => {
    await handleMcpRequest(res.locals.tenant, req, res, req.body);
  });
  const server = createServer(app);

  const tenants = [
    { schemaName: "restaurant_a", token: process.env.RESTAURANT_A_TOKEN },
    { schemaName: "restaurant_b", token: process.env.RESTAURANT_B_TOKEN },
  ].map((tenant) => ({
    ...tenant,
    tableId: randomUUID(),
    tableNumber: randomInt(100_000, 2_000_000_000),
    bookingId: randomUUID(),
  }));

  const seededTenants: typeof tenants = [];
  let endpoint: string;

  beforeAll(async () => {
    for (const tenant of tenants) {
      if (!tenant.token) {
        throw new Error(`Missing seed token for ${tenant.schemaName}`);
      }

      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          `INSERT INTO "${tenant.schemaName}".restaurant_tables
            (table_id, table_number, capacity)
          VALUES ($1::uuid, $2, 4)`,
          tenant.tableId,
          tenant.tableNumber,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "${tenant.schemaName}".bookings
            (booking_id, table_id, guest_name, party_size, starts_at, ends_at)
          VALUES ($1::uuid, $2::uuid, $3, 2, $4::timestamptz,
                  $4::timestamptz + INTERVAL '2 hours')`,
          tenant.bookingId,
          tenant.tableId,
          tenant.schemaName,
          startsAt,
        );
      });
      seededTenants.push(tenant);
    }

    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("MCP test server did not bind to a TCP port");
    }
    endpoint = `http://127.0.0.1:${address.port}/mcp`;
  });

  afterAll(async () => {
    try {
      if (server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        });
      }

      for (const tenant of seededTenants) {
        await prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(
            `DELETE FROM "${tenant.schemaName}".bookings WHERE table_id = $1::uuid`,
            tenant.tableId,
          );
          await tx.$executeRawUnsafe(
            `DELETE FROM "${tenant.schemaName}".restaurant_tables WHERE table_id = $1::uuid`,
            tenant.tableId,
          );
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  async function callTool(
    tenant: (typeof tenants)[number],
    name: string,
    args: Record<string, unknown>,
  ) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tenant.token}`,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-11-25",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
    const body = await response.text();
    expect(response.status).toBe(200);
    const payload = response.headers.get("content-type")?.includes("text/event-stream")
      ? body
          .split(/\r?\n/)
          .find((line) => line.startsWith("data: "))
          ?.slice(6)
      : body;
    expect(payload).toBeDefined();

    const { result } = JSON.parse(payload!);
    expect(result).toBeDefined();
    return result;
  }

  it("lists only the authenticated tenant's bookings during concurrent requests", async () => {
    await Promise.all(
      tenants.map(async (tenant) => {
        const result = await callTool(tenant, "list_bookings", { date });
        expect(result.isError).toBeUndefined();

        const { bookings } = JSON.parse(result.content[0].text);
        const fixtureIds: string[] = tenants.map(({ bookingId }) => bookingId);
        expect(
          bookings.filter((booking: { booking_id: string }) =>
            fixtureIds.includes(booking.booking_id),
          ),
        ).toEqual([
          expect.objectContaining({
            booking_id: tenant.bookingId,
            table_id: tenant.tableId,
            table_number: tenant.tableNumber,
            guest_name: tenant.schemaName,
          }),
        ]);
      }),
    );
  });

  it.each([
    [0, 1],
    [1, 0],
  ])("rejects cross-tenant writes from tenant %i to tenant %i", async (from, to) => {
    const caller = tenants[from]!;
    const owner = tenants[to]!;

    const creation = await callTool(caller, "create_booking", {
      table_id: owner.tableId,
      guest_name: "Tenant isolation test",
      party_size: 2,
      starts_at: `${date}T21:00:00.000Z`,
    });
    expect(creation).toMatchObject({
      isError: true,
      content: [{ type: "text", text: expect.stringContaining("Table not found") }],
    });

    const cancellation = await callTool(caller, "cancel_booking", {
      booking_id: owner.bookingId,
    });
    expect(cancellation).toMatchObject({
      isError: true,
      content: [{ type: "text", text: expect.stringContaining("Booking not found") }],
    });

    const ownerBookings = await prisma.$queryRawUnsafe(
      `SELECT booking_id, status FROM "${owner.schemaName}".bookings
       WHERE table_id = $1::uuid`,
      owner.tableId,
    );
    expect(ownerBookings).toEqual([{ booking_id: owner.bookingId, status: "confirmed" }]);
  });
});
