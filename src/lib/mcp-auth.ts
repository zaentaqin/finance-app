import crypto from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, mcpOAuthTokens, users, type Role } from "@/db";

export const DEFAULT_MCP_CLIENT_ID = "mcp-default-client";
export const SESSION_COOKIE_NAME = "finance_session";

const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface McpAuthContext {
  userId: string;
  role: Role;
  email: string;
  name: string | null;
  tokenId: string;
}

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    process.env.DATABASE_URL ||
    "finance-reporting-local-session-secret"
  );
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function createSessionToken(userId: string): string {
  const payload = JSON.stringify({
    userId,
    exp: Date.now() + SESSION_TTL_MS,
  });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = signPayload(payloadB64);

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as { userId?: string; exp?: number };
    if (!parsed.userId || !parsed.exp || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed.userId;
  } catch {
    return null;
  }
}

export async function getSessionUserIdFromCookies(): Promise<string | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(raw);
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.get("authorization");
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Resolves the authenticated user from a Bearer token in mcp_oauth_tokens.
 * Returns null if the token is missing, invalid, or expired.
 */
export async function resolveMcpAuth(
  req: Request,
): Promise<McpAuthContext | null> {
  const token = extractBearerToken(req);
  if (!token) return null;

  const now = new Date();
  const tokenRow = await db.query.mcpOAuthTokens.findFirst({
    where: and(
      eq(mcpOAuthTokens.accessToken, token),
      gt(mcpOAuthTokens.expiresAt, now),
    ),
    with: {
      user: {
        columns: {
          id: true,
          role: true,
          email: true,
          name: true,
        },
      },
    },
  });

  if (!tokenRow || !tokenRow.user) {
    return null;
  }

  return {
    userId: tokenRow.user.id,
    role: tokenRow.user.role,
    email: tokenRow.user.email,
    name: tokenRow.user.name,
    tokenId: tokenRow.id,
  };
}

export async function resolveMcpUserId(req: Request): Promise<string | null> {
  const auth = await resolveMcpAuth(req);
  return auth?.userId ?? null;
}

export async function createAuthorizationCode(params: {
  userId: string;
  codeChallenge: string;
  codeChallengeMethod?: string;
  clientId?: string;
  redirectUri: string;
}): Promise<string> {
  const code = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);

  await db.insert(mcpOAuthTokens).values({
    userId: params.userId,
    code,
    codeChallenge: params.codeChallenge,
    codeChallengeMethod: params.codeChallengeMethod || "S256",
    clientId: params.clientId || DEFAULT_MCP_CLIENT_ID,
    redirectUri: params.redirectUri,
    expiresAt,
  });

  return code;
}

export function verifyPkceS256(
  codeVerifier: string,
  codeChallenge: string,
): boolean {
  const computed = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(codeChallenge, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export type TokenExchangeResult =
  | {
      ok: true;
      data: {
        access_token: string;
        token_type: "Bearer";
        expires_in: number;
        refresh_token: string;
        scope: string;
      };
    }
  | {
      ok: false;
      error: "invalid_grant" | "invalid_request";
      error_description: string;
    };

export async function exchangeCodeForTokens(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId?: string;
}): Promise<TokenExchangeResult> {
  const now = new Date();
  const row = await db.query.mcpOAuthTokens.findFirst({
    where: eq(mcpOAuthTokens.code, params.code),
  });

  if (!row || !row.expiresAt || row.expiresAt <= now) {
    return {
      ok: false,
      error: "invalid_grant",
      error_description: "Authorization code is invalid or expired.",
    };
  }

  if (!row.redirectUri || row.redirectUri !== params.redirectUri) {
    return {
      ok: false,
      error: "invalid_grant",
      error_description: "redirect_uri does not match.",
    };
  }

  if (
    params.clientId &&
    row.clientId &&
    params.clientId !== row.clientId
  ) {
    return {
      ok: false,
      error: "invalid_grant",
      error_description: "client_id does not match.",
    };
  }

  if (
    row.codeChallengeMethod &&
    row.codeChallengeMethod.toUpperCase() !== "S256"
  ) {
    return {
      ok: false,
      error: "invalid_request",
      error_description: "Only S256 code_challenge_method is supported.",
    };
  }

  if (
    !row.codeChallenge ||
    !params.codeVerifier ||
    !verifyPkceS256(params.codeVerifier, row.codeChallenge)
  ) {
    return {
      ok: false,
      error: "invalid_grant",
      error_description: "PKCE code_verifier verification failed.",
    };
  }

  const accessToken = crypto.randomBytes(32).toString("hex");
  const refreshToken = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

  await db
    .update(mcpOAuthTokens)
    .set({
      code: null,
      accessToken,
      refreshToken,
      expiresAt,
      updatedAt: new Date(),
    })
    .where(eq(mcpOAuthTokens.id, row.id));

  return {
    ok: true,
    data: {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: Math.floor(TOKEN_TTL_MS / 1000),
      refresh_token: refreshToken,
      scope: "mcp",
    },
  };
}

export async function rotateRefreshToken(
  refreshToken: string,
): Promise<TokenExchangeResult> {
  const now = new Date();
  const row = await db.query.mcpOAuthTokens.findFirst({
    where: and(
      eq(mcpOAuthTokens.refreshToken, refreshToken),
      gt(mcpOAuthTokens.expiresAt, now),
    ),
  });

  if (!row) {
    return {
      ok: false,
      error: "invalid_grant",
      error_description: "Refresh token is invalid or expired.",
    };
  }

  const nextAccessToken = crypto.randomBytes(32).toString("hex");
  const nextRefreshToken = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

  await db
    .update(mcpOAuthTokens)
    .set({
      accessToken: nextAccessToken,
      refreshToken: nextRefreshToken,
      expiresAt,
      updatedAt: new Date(),
    })
    .where(eq(mcpOAuthTokens.id, row.id));

  return {
    ok: true,
    data: {
      access_token: nextAccessToken,
      token_type: "Bearer",
      expires_in: Math.floor(TOKEN_TTL_MS / 1000),
      refresh_token: nextRefreshToken,
      scope: "mcp",
    },
  };
}

export async function findUserById(userId: string) {
  return db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: {
      id: true,
      email: true,
      name: true,
      role: true,
    },
  });
}
