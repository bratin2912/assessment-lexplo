
import { afterAll, describe, expect, it } from "@jest/globals";
import { randomUUID } from "node:crypto";

import { prisma } from "../../src/database/prisma.js";
import { provisionTenant } from "../../src/tenants/tenant-provisioning.service.js";

describe("Create restaurant tenant", () => {
  const uniqueId = randomUUID().replaceAll("-", "");
  const schemaName = `test_restaurant_${uniqueId}`;
  const restaurantName = "Jest Test Restaurant";
  const token = `jest-test-token-${randomUUID()}`;

  afterAll(async () => {
    // Remove test schema and registry record.
    await prisma.$executeRawUnsafe(
      `DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`,
    );

    await prisma.tenant.deleteMany({
      where: { schemaName },
    });

    await prisma.$disconnect();
  });

  it("creates a restaurant tenant and its database schema", async () => {
    const tenant = await provisionTenant({
      name: restaurantName,
      schemaName,
      token,
    });

    expect(tenant).toBeDefined();
    expect(tenant.name).toBe(restaurantName);
    expect(tenant.schemaName).toBe(schemaName);

    const registeredTenant = await prisma.tenant.findUnique({
      where: { schemaName },
    });

    expect(registeredTenant).not.toBeNull();
    expect(registeredTenant?.name).toBe(restaurantName);
    expect(registeredTenant?.isActive).toBe(true);

    const schemas = await prisma.$queryRaw<
      Array<{ schema_name: string }>
    >`
      SELECT schema_name
      FROM information_schema.schemata
      WHERE schema_name = ${schemaName}
    `;

    expect(schemas).toHaveLength(1);
    expect(schemas).toHaveLength(1);
    expect(schemas[0]?.schema_name).toBe(schemaName);  });

  it("does not create a duplicate tenant for the same schema", async () => {
    await expect(
      provisionTenant({
        name: restaurantName,
        schemaName,
        token: `another-token-${randomUUID()}`,
      }),
    ).rejects.toThrow();
  });
});
