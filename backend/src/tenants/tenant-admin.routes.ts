import { Router } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import * as z from "zod/v4";

import { env } from "../config/env.js";
import { provisionTenant } from "./tenant-provisioning.service.js";

const router = Router();

const createTenantSchema = z.object({
  name: z.string().trim().min(1).max(150),
});

function generateSchemaName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 35);

  const suffix = randomUUID().replace(/-/g, "").slice(0, 8);

  return `restaurant_${slug || "tenant"}_${suffix}`;
}

router.post("/tenants", async (req, res) => {
  const authorization = req.headers.authorization;

  if (authorization !== `Bearer ${env.adminApiToken}`) {
    res.status(401).json({
      error: "Unauthorized",
    });
    return;
  }

  const parsed = createTenantSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid request",
      details: parsed.error.issues,
    });
    return;
  }

  const name = parsed.data.name;
  const token = randomBytes(32).toString("base64url");
  const schemaName = generateSchemaName(name);

  try {
    const tenant = await provisionTenant({
      name,
      token,
      schemaName,
    });

    res.status(201).json({
      message: "Restaurant provisioned successfully",
      restaurant: {
        tenantId: tenant.tenantId,
        name: tenant.name,
        schemaName: tenant.schemaName,
      },
      token,
      warning: "Store this token securely. It will not be returned again.",
    });
  } catch (error) {
    console.error("Tenant provisioning failed:", error);

    res.status(500).json({
      error: "Unable to provision restaurant",
    });
  }
});

export default router;
