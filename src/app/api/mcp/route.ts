import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getBaseUrl } from "@/lib/env";
import { resolveMcpAuth } from "@/lib/mcp-auth";
import {
  CORS_HEADERS,
  STREAMING_HEADERS,
  corsOptionsResponse,
  withHeaders,
} from "@/lib/mcp-http";
import { createMcpServer, isProtectedTool } from "@/lib/mcp-logic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface JsonRpcRequestShape {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: {
    name?: string;
  };
}

function unauthorizedResponse(
  baseUrl: string,
  requestId: string | number | null = null,
): Response {
  const resourceMetadataUrl = `${baseUrl}/.well-known/oauth-protected-resource`;
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: requestId,
      error: {
        code: -32001,
        message: "Authentication required",
        data: {
          login_url: `${baseUrl}/oauth/authorize`,
          oauth_metadata: {
            issuer: baseUrl,
            authorization_endpoint: `${baseUrl}/oauth/authorize`,
            token_endpoint: `${baseUrl}/api/oauth/token`,
            registration_endpoint: `${baseUrl}/api/oauth/register`,
            resource_metadata: resourceMetadataUrl,
          },
        },
      },
    }),
    {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "WWW-Authenticate": `Bearer realm="Finance Reporting", resource_metadata="${resourceMetadataUrl}"`,
        ...STREAMING_HEADERS,
        ...CORS_HEADERS,
      },
    },
  );
}

function normalizeAcceptForPost(req: Request): Request {
  const accept = req.headers.get("accept") || "";
  if (
    accept.includes("application/json") &&
    accept.includes("text/event-stream")
  ) {
    return req;
  }

  const headers = new Headers(req.headers);
  headers.set("accept", "application/json, text/event-stream");
  return new Request(req.url, {
    method: req.method,
    headers,
  });
}

export async function OPTIONS() {
  return corsOptionsResponse();
}

export async function GET(req: Request) {
  const baseUrl = getBaseUrl(req);
  const accept = req.headers.get("accept") || "";

  if (!accept.includes("text/event-stream")) {
    return new Response("Finance Reporting MCP Server (Stateless) is active.", {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        ...STREAMING_HEADERS,
        ...CORS_HEADERS,
      },
    });
  }

  const auth = await resolveMcpAuth(req);
  const server = createMcpServer(auth);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  await server.connect(transport);
  const response = await transport.handleRequest(req);

  return withHeaders(response, {
    Link: `<${baseUrl}/.well-known/oauth-protected-resource>; rel="oauth-protected-resource"`,
    ...STREAMING_HEADERS,
    ...CORS_HEADERS,
  });
}

export async function POST(req: Request) {
  const baseUrl = getBaseUrl(req);

  let parsedBody: unknown;
  try {
    parsedBody = await req.json();
  } catch {
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32700,
          message: "Parse error: Invalid JSON",
        },
      }),
      {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          ...STREAMING_HEADERS,
          ...CORS_HEADERS,
        },
      },
    );
  }

  const auth = await resolveMcpAuth(req);
  const messages = Array.isArray(parsedBody) ? parsedBody : [parsedBody];

  for (const msg of messages as JsonRpcRequestShape[]) {
    if (
      msg &&
      typeof msg === "object" &&
      msg.method === "tools/call" &&
      typeof msg.params?.name === "string" &&
      isProtectedTool(msg.params.name) &&
      !auth
    ) {
      return unauthorizedResponse(baseUrl, msg.id ?? null);
    }
  }

  const server = createMcpServer(auth);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  try {
    const normalizedReq = normalizeAcceptForPost(req);
    const response = await transport.handleRequest(normalizedReq, {
      parsedBody,
    });
    return withHeaders(response, {
      ...STREAMING_HEADERS,
      ...CORS_HEADERS,
    });
  } finally {
    await server.close().catch(() => {});
  }
}

export async function DELETE(req: Request) {
  const server = createMcpServer(null);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  await server.connect(transport);
  try {
    const response = await transport.handleRequest(req);
    return withHeaders(response, {
      ...STREAMING_HEADERS,
      ...CORS_HEADERS,
    });
  } finally {
    await server.close().catch(() => {});
  }
}
