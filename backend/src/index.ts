import { createMcpExpressApp } from "@modelcontextprotocol/express";
import type { Request, Response } from "express";

import { env } from "./config/env.js";
import { createTokenAuth } from "./auth/token-auth.js";
import { handleMcpRequest } from "./server.js";
import tenantAdminRouter from "./tenants/tenant-admin.routes.js";

import type { TenantContext } from "./tenants/tenant.types.js";

import cors from "cors";

const app = createMcpExpressApp();

app.use(
  cors({
    origin: "http://localhost:5173",
    methods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Authorization",
      "Content-Type",
      "Accept",
      "Mcp-Protocol-Version",
      "Mcp-Session-Id",
      "Last-Event-ID",
    ],
    exposedHeaders: [
      "Mcp-Session-Id",
      "Mcp-Protocol-Version",
    ],
    credentials: false,
    optionsSuccessStatus: 204,
  }),
);

// Health check
app.get("/healthz", (_req: Request, res: Response) => {
  res.status(200).json({
    status: "ok",
    service: "tablet ap-mcp",
  });
});

// Administrative tenant provisioning API
app.use("/admin", tenantAdminRouter);

// MCP endpoint
app.post("/mcp", createTokenAuth, async (req, res) => {
  const tenant = res.locals.tenant as TenantContext;

  try {
    await handleMcpRequest(tenant, req, res, req.body);
  } catch (error) {
    console.error("MCP request failed:", error);

    if (!res.headersSent) {
      res.status(500).json({
        error: "Internal server error",
      });
    }
  }
});

app.listen(env.port, env.host, () => {
  console.log(`TableTap MCP server listening at http://${env.host}:${env.port}`);
});
