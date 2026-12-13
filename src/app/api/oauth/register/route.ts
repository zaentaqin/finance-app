import { NextResponse } from "next/server";
import { DEFAULT_MCP_CLIENT_ID } from "@/lib/mcp-auth";
import { CORS_HEADERS, corsOptionsResponse } from "@/lib/mcp-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return corsOptionsResponse();
}

export async function POST(req: Request) {
  let body: Record<string, unknown> = {};
  try {
    const text = await req.text();
    if (text.trim()) {
      body = JSON.parse(text) as Record<string, unknown>;
    }
  } catch {
    return NextResponse.json(
      {
        error: "invalid_client_metadata",
        error_description: "Request body must be valid JSON.",
      },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const redirectUris = Array.isArray(body.redirect_uris)
    ? body.redirect_uris.filter((u): u is string => typeof u === "string")
    : undefined;

  const responsePayload: Record<string, unknown> = {
    client_id: DEFAULT_MCP_CLIENT_ID,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  };

  if (redirectUris && redirectUris.length > 0) {
    responsePayload.redirect_uris = redirectUris;
  }

  if (typeof body.client_name === "string" && body.client_name.trim()) {
    responsePayload.client_name = body.client_name.trim();
  }

  return NextResponse.json(responsePayload, {
    status: 201,
    headers: CORS_HEADERS,
  });
}
