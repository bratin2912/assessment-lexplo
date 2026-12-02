import { authenticateTenantToken } from "./token-auth.js";
import type { TenantContext } from "../tenants/tenant.types.js";

export async function resolveTenant(
  authorization: string | undefined,
): Promise<TenantContext> {
  if (!authorization) {
    throw new Error("Missing authorization header");
  }

  const match = authorization.match(/^Bearer\s+(\S+)$/i);
  const token = match?.[1];

  if (!token) {
    throw new Error("Invalid authorization header");
  }

  return authenticateTenantToken(token);
}
