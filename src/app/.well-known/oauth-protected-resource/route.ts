import { NextResponse } from "next/server";
import { getBaseUrl } from "@/lib/env";
import { CORS_HEADERS, corsOptionsResponse } from "@/lib/mcp-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return corsOptionsResponse();
}

export async function GET(req: Request) {
  const baseUrl = getBaseUrl(req);

  return NextResponse.json(
    {
      resource: baseUrl,
      authorization_servers: [baseUrl],
      resource_name: "Finance Reporting MCP",
      bearer_methods_supported: ["header"],
    },
    {
      status: 200,
      headers: CORS_HEADERS,
    },
  );
}
