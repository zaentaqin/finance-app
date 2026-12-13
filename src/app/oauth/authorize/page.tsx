import { redirect } from "next/navigation";
import {
  DEFAULT_MCP_CLIENT_ID,
  findUserById,
  getSessionUserIdFromCookies,
} from "@/lib/mcp-auth";
import AuthorizeConsentCard from "./consent-card";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstParam(
  params: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const val = params[key];
  if (Array.isArray(val)) return val[0];
  return val;
}

export default async function OAuthAuthorizePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const resolvedParams = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(resolvedParams)) {
    if (typeof value === "string") {
      query.set(key, value);
    } else if (Array.isArray(value) && value[0] !== undefined) {
      query.set(key, value[0]);
    }
  }

  const currentAuthorizeUrl = query.toString()
    ? `/oauth/authorize?${query.toString()}`
    : "/oauth/authorize";
  const loginRedirectUrl = `/login?callbackUrl=${encodeURIComponent(currentAuthorizeUrl)}`;

  const sessionUserId = await getSessionUserIdFromCookies();
  if (!sessionUserId) {
    redirect(loginRedirectUrl);
  }

  const user = await findUserById(sessionUserId);
  if (!user) {
    redirect(loginRedirectUrl);
  }

  const redirectUri = firstParam(resolvedParams, "redirect_uri") || "";
  const codeChallenge = firstParam(resolvedParams, "code_challenge") || "";
  const codeChallengeMethod =
    firstParam(resolvedParams, "code_challenge_method") || "S256";
  const clientId =
    firstParam(resolvedParams, "client_id") || DEFAULT_MCP_CLIENT_ID;
  const state = firstParam(resolvedParams, "state");
  const scope = firstParam(resolvedParams, "scope");

  let isValidRequest = Boolean(redirectUri && codeChallenge);
  if (isValidRequest) {
    try {
      const parsed = new URL(redirectUri);
      isValidRequest = parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      isValidRequest = false;
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-background px-4 py-12 relative overflow-hidden">
      <div className="absolute inset-0 -z-10 opacity-[0.04] pointer-events-none">
        <div className="w-full h-full bg-[radial-gradient(#16a34a_0.5px,transparent_0.5px)] bg-[length:24px_24px]" />
      </div>

      {!isValidRequest ? (
        <div className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-2xl p-6 md:p-8 shadow-sm space-y-3">
          <h1 className="text-lg font-bold text-on-surface">
            Permintaan OAuth Tidak Lengkap
          </h1>
          <p className="text-sm text-on-surface-variant">
            Parameter <code>redirect_uri</code> dan{" "}
            <code>code_challenge</code> (PKCE S256) wajib disertakan oleh klien MCP.
          </p>
        </div>
      ) : (
        <AuthorizeConsentCard
          user={user}
          oauthParams={{
            clientId,
            redirectUri,
            codeChallenge,
            codeChallengeMethod,
            state,
            scope,
          }}
          loginSwitchUrl={loginRedirectUrl}
        />
      )}
    </main>
  );
}
