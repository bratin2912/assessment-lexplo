import "dotenv/config";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../src/database/prisma.js";

const backendRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const migrationsPath = path.join(
  backendRoot,
  "prisma-tenant",
  "migrations",
);

const schemaPath = path.join(
  backendRoot,
  "prisma-tenant",
  "schema.prisma",
);

const TEMPLATE_SCHEMA = "tenant_template";

interface Tenant {
  tenantId: string;
  name: string;
  schemaName: string;
}

function validateSchemaName(schemaName: string) {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(schemaName)) {
    throw new Error(`Invalid tenant schema name: ${schemaName}`);
  }
}

function prepareRuntime(schemaName: string) {
  validateSchemaName(schemaName);

  const runtimeDir = mkdtempSync(
    path.join(backendRoot, `.tenant-migration-${schemaName}-`),
  );

  try {
    const runtimeSchemaPath = path.join(runtimeDir, "schema.prisma");
    const runtimeMigrationsPath = path.join(runtimeDir, "migrations");

    writeFileSync(
      runtimeSchemaPath,
      readFileSync(schemaPath, "utf8").replaceAll(
        TEMPLATE_SCHEMA,
        schemaName,
      ),
    );

    cpSync(migrationsPath, runtimeMigrationsPath, {
      recursive: true,
    });

    for (const entry of readdirSync(runtimeMigrationsPath, {
      withFileTypes: true,
    })) {
      if (!entry.isDirectory()) continue;

      const migrationDir = path.join(
        runtimeMigrationsPath,
        entry.name,
      );

      for (const file of readdirSync(migrationDir)) {
        if (!file.endsWith(".sql")) continue;

        const filePath = path.join(migrationDir, file);

        writeFileSync(
          filePath,
          readFileSync(filePath, "utf8").replaceAll(
            TEMPLATE_SCHEMA,
            schemaName,
          ),
        );
      }
    }

    const configPath = path.join(runtimeDir, "prisma.config.ts");

    writeFileSync(
      configPath,
      `
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: ${JSON.stringify(runtimeSchemaPath)},
  migrations: {
    path: ${JSON.stringify(runtimeMigrationsPath)},
  },
  datasource: {
    url: process.env.DATABASE_URL!,
  },
});
`,
    );

    return { runtimeDir, configPath };
  } catch (error) {
    rmSync(runtimeDir, { recursive: true, force: true });
    throw error;
  }
}

async function migrateTenant(
  tenant: Tenant,
  databaseUrl: string,
) {
  console.log(`\nMigrating ${tenant.name} (${tenant.schemaName})`);

  const { runtimeDir, configPath } = prepareRuntime(
    tenant.schemaName,
  );

  try {
    const tenantUrl = new URL(databaseUrl);
    tenantUrl.searchParams.set("schema", tenant.schemaName);

    execFileSync(
      "npx",
      [
        "prisma",
        "migrate",
        "deploy",
        "--config",
        configPath,
      ],
      {
        cwd: backendRoot,
        stdio: "inherit",
        env: {
          ...process.env,
          DATABASE_URL: tenantUrl.toString(),
        },
      },
    );

    console.log(`Migration completed: ${tenant.name}`);
  } finally {
    rmSync(runtimeDir, { recursive: true, force: true });
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!existsSync(schemaPath) || !existsSync(migrationsPath)) {
    throw new Error("Tenant Prisma schema or migrations directory is missing.");
  }

  const migrationDirs = readdirSync(migrationsPath, {
    withFileTypes: true,
  }).filter((entry) => entry.isDirectory());

  if (migrationDirs.length === 0) {
    throw new Error(
      "No tenant migrations found. Generate the initial tenant migration first.",
    );
  }

  const requestedSchema = process.argv[2];

  if (requestedSchema) {
    validateSchemaName(requestedSchema);
  }

  const tenants = await prisma.tenant.findMany({
    where: {
      isActive: true,
      ...(requestedSchema ? { schemaName: requestedSchema } : {}),
    },
    select: {
      tenantId: true,
      name: true,
      schemaName: true,
    },
    orderBy: {
      name: "asc",
    },
  });

  if (requestedSchema && tenants.length === 0) {
    throw new Error(`Active tenant not found: ${requestedSchema}`);
  }

  if (tenants.length === 0) {
    console.log("No active tenants found.");
    return;
  }

  const failures: string[] = [];

  for (const tenant of tenants) {
    try {
      await migrateTenant(tenant, databaseUrl);
    } catch (error) {
      console.error(`Failed to migrate ${tenant.name}:`, error);
      failures.push(tenant.name);
    }
  }

  console.log("\n========== MIGRATION SUMMARY ==========");
  console.log(`Total tenants: ${tenants.length}`);
  console.log(`Succeeded: ${tenants.length - failures.length}`);
  console.log(`Failed: ${failures.length}`);

  if (failures.length > 0) {
    throw new Error(`Migration failed for: ${failures.join(", ")}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
