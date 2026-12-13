import { NextResponse } from "next/server";
import {
  exchangeCodeForTokens,
  rotateRefreshToken,
} from "@/lib/mcp-auth";
import { CORS_HEADERS, corsOptionsResponse } from "@/lib/mcp-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOKEN_HEADERS: Record<string, string> = {
  ...CORS_HEADERS,
  "Cache-Control": "no-store",
  Pragma: "no-cache",
};

export async function OPTIONS() {
  return corsOptionsResponse();
}

async function parseTokenRequestBody(
  req: Request,
): Promise<Record<string, string> | null> {
  const contentType = req.headers.get("content-type") || "";
  const raw = await req.text();

  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string") out[k] = v;
      }
      return out;
    } catch {
      return null;
    }
  }

  const params = new URLSearchParams(raw);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

export async function POST(req: Request) {
  const params = await parseTokenRequestBody(req);
  if (!params) {
    return NextResponse.json(
      {
        error: "invalid_request",
        error_description: "Invalid request body.",
      },
      { status: 400, headers: TOKEN_HEADERS },
    );
  }

  const grantType = params.grant_type;

  if (grantType === "authorization_code") {
    const code = params.code;
    const codeVerifier = params.code_verifier;
    const redirectUri = params.redirect_uri;
    const clientId = params.client_id;

    if (!code || !codeVerifier || !redirectUri) {
      return NextResponse.json(
        {
          error: "invalid_request",
          error_description:
            "code, code_verifier, and redirect_uri are required.",
        },
        { status: 400, headers: TOKEN_HEADERS },
      );
    }

    const result = await exchangeCodeForTokens({
      code,
      codeVerifier,
      redirectUri,
      clientId,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          error_description: result.error_description,
        },
        { status: 400, headers: TOKEN_HEADERS },
      );
    }

    return NextResponse.json(result.data, {
      status: 200,
      headers: TOKEN_HEADERS,
    });
  }

  if (grantType === "refresh_token") {
    const refreshToken = params.refresh_token;
    if (!refreshToken) {
      return NextResponse.json(
        {
          error: "invalid_request",
          error_description: "refresh_token is required.",
        },
        { status: 400, headers: TOKEN_HEADERS },
      );
    }

    const result = await rotateRefreshToken(refreshToken);
    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          error_description: result.error_description,
        },
        { status: 400, headers: TOKEN_HEADERS },
      );
    }

    return NextResponse.json(result.data, {
      status: 200,
      headers: TOKEN_HEADERS,
    });
  }

  return NextResponse.json(
    {
      error: "unsupported_grant_type",
      error_description:
        "Only authorization_code and refresh_token grant types are supported.",
    },
    { status: 400, headers: TOKEN_HEADERS },
  );
}
