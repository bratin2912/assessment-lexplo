import { createHash, randomUUID } from "node:crypto";
import { prisma } from "../database/prisma.js";

export interface ProvisionTenantInput {
  name: string;
  token: string;
  schemaName: string;
}

export interface ProvisionedTenant {
  tenantId: string;
  name: string;
  schemaName: string;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}


function quoteSchemaName(schemaName: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(schemaName)) {
    throw new Error("Invalid tenant schema name");
  }

  return `"${schemaName}"`;
}

export async function provisionTenant(
  input: ProvisionTenantInput,
): Promise<ProvisionedTenant> {
  const name = input.name.trim();
  const token = input.token.trim();

  if (!name || name.length > 150) {
    throw new Error("Restaurant name must contain 1–150 characters");
  }

  if (token.length < 32) {
    throw new Error("Tenant token must contain at least 32 characters");
  }

  const schemaName = quoteSchemaName(input.schemaName);
  const tokenHash = hashToken(token);

  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.tenant.findUnique({
        where: { tokenHash },
      });

      if (existing) {
        if (
          existing.name !== name ||
          existing.schemaName !== input.schemaName
        ) {
          throw new Error(
            "Token is already registered to another tenant",
          );
        }

        if (!existing.isActive) {
          throw new Error("Tenant already exists but is deactivated");
        }

        return {
          tenantId: existing.tenantId,
          name: existing.name,
          schemaName: existing.schemaName,
        };
      }

      const tenantId = randomUUID();

      await tx.$executeRawUnsafe(
        `CREATE SCHEMA ${schemaName}`,
      );

      // Register the tenant in the central registry.
      const tenant = await tx.tenant.create({
        data: {
          tenantId,
          name,
          schemaName: input.schemaName,
          tokenHash,
        },
      });

      return {
        tenantId: tenant.tenantId,
        name: tenant.name,
        schemaName: tenant.schemaName,
      };
    },
    {
      maxWait: 10_000,
      timeout: 30_000,
    },
  );
}
