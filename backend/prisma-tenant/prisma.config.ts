import "dotenv/config";
import { defineConfig } from "prisma/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

const databaseUrl = new URL(process.env.DATABASE_URL!);
databaseUrl.searchParams.set("schema", "tenant_template");

export default defineConfig({
  schema: path.join(currentDir, "schema.prisma"),
  migrations: {
    path: path.join(currentDir, "migrations"),
  },
  datasource: {
    url: databaseUrl.toString(),
  },
});
