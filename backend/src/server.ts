import { McpServer } from "@modelcontextprotocol/server";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";

import type { TenantContext } from "./tenants/tenant.types.js";

import { registerBookingTools } from "./bookings/booking-tools.js";

export function createTenantMcpServer(tenant: TenantContext): McpServer {
  const server = new McpServer(
    {
      name: "tablet ap-mcp",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  registerBookingTools(server, tenant);

  return server;
}

export async function handleMcpRequest(
  tenant: TenantContext,
  req: Parameters<NodeStreamableHTTPServerTransport["handleRequest"]>[0],
  res: Parameters<NodeStreamableHTTPServerTransport["handleRequest"]>[1],
  body: unknown,
): Promise<void> {
  const server = createTenantMcpServer(tenant);

  const transport = new NodeStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}
