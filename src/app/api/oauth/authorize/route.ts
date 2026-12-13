import { NextResponse } from "next/server";
import {
  DEFAULT_MCP_CLIENT_ID,
  createAuthorizationCode,
  findUserById,
  getSessionUserIdFromCookies,
} from "@/lib/mcp-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isValidRedirectUri(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const sessionUserId = await getSessionUserIdFromCookies();
  if (!sessionUserId) {
    return NextResponse.json(
      { error: "unauthorized", error_description: "Silakan login terlebih dahulu." },
      { status: 401 },
    );
  }

  const user = await findUserById(sessionUserId);
  if (!user) {
    return NextResponse.json(
      { error: "unauthorized", error_description: "Sesi pengguna tidak valid." },
      { status: 401 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "invalid_request", error_description: "Payload JSON tidak valid." },
      { status: 400 },
    );
  }

  const redirectUri =
    typeof body.redirect_uri === "string" ? body.redirect_uri.trim() : "";
  const clientId =
    typeof body.client_id === "string" && body.client_id.trim()
      ? body.client_id.trim()
      : DEFAULT_MCP_CLIENT_ID;
  const codeChallenge =
    typeof body.code_challenge === "string" ? body.code_challenge.trim() : "";
  const codeChallengeMethod =
    typeof body.code_challenge_method === "string" &&
    body.code_challenge_method.trim()
      ? body.code_challenge_method.trim().toUpperCase()
      : "S256";
  const state = typeof body.state === "string" ? body.state : undefined;
  const action = body.action === "deny" ? "deny" : "approve";

  if (!redirectUri || !isValidRedirectUri(redirectUri)) {
    return NextResponse.json(
      { error: "invalid_request", error_description: "redirect_uri tidak valid." },
      { status: 400 },
    );
  }

  const targetUrl = new URL(redirectUri);

  if (action === "deny") {
    targetUrl.searchParams.set("error", "access_denied");
    targetUrl.searchParams.set(
      "error_description",
      "Pengguna menolak permintaan otorisasi.",
    );
    if (state) targetUrl.searchParams.set("state", state);
    return NextResponse.json({ redirectUrl: targetUrl.toString() });
  }

  if (!codeChallenge) {
    return NextResponse.json(
      {
        error: "invalid_request",
        error_description: "code_challenge (PKCE) wajib disertakan.",
      },
      { status: 400 },
    );
  }

  if (codeChallengeMethod !== "S256") {
    return NextResponse.json(
      {
        error: "invalid_request",
        error_description: "Hanya code_challenge_method=S256 yang didukung.",
      },
      { status: 400 },
    );
  }

  const code = await createAuthorizationCode({
    userId: user.id,
    codeChallenge,
    codeChallengeMethod,
    clientId,
    redirectUri,
  });

  targetUrl.searchParams.set("code", code);
  if (state) {
    targetUrl.searchParams.set("state", state);
  }

  return NextResponse.json({ redirectUrl: targetUrl.toString() });
}
