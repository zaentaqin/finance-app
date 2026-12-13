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
      issuer: baseUrl,
      authorization_endpoint: `${baseUrl}/oauth/authorize`,
      token_endpoint: `${baseUrl}/api/oauth/token`,
      registration_endpoint: `${baseUrl}/api/oauth/register`,
      response_types_supported: ["code"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["client_secret_post", "none"],
      grant_types_supported: ["authorization_code", "refresh_token"],
    },
    {
      status: 200,
      headers: CORS_HEADERS,
    },
  );
}
