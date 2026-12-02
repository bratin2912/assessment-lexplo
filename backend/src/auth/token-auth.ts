import type { RequestHandler } from "express";
import { createHash } from "node:crypto";
import { prisma } from "../database/prisma.js";
import { resolveTenant } from "./tenant-resolver.js";

export async function authenticateTenantToken(token: string) {
  if (!token || token.length < 32) {
    throw new Error("Invalid authentication token");
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");

  const tenant = await prisma.tenant.findUnique({
    where: { tokenHash },
    select: {
      tenantId: true,
      name: true,
      schemaName: true,
      isActive: true,
    },
  });

  if (!tenant || !tenant.isActive) {
    throw new Error("Invalid or inactive tenant token");
  }

  return {
    tenantId: tenant.tenantId,
    name: tenant.name,
    schemaName: tenant.schemaName,
  };
}

export const createTokenAuth: RequestHandler = async (req, res, next) => {
  try {
    const tenant = await resolveTenant(req.headers.authorization);
    res.locals.tenant = tenant;
    next();
  } catch {
    res.status(401).json({
      error: "Unauthorized",
    });
  }
};
