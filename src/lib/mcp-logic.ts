import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createId } from "@paralleldrive/cuid2";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  financialReports,
  reportCategoryEnum,
  reportStatusEnum,
  reportTypeEnum,
} from "@/db";
import type { McpAuthContext } from "./mcp-auth";

export const PROTECTED_TOOLS = [
  "list_reports",
  "get_financial_summary",
  "create_report",
] as const;

const PROTECTED_TOOL_SET = new Set<string>(PROTECTED_TOOLS);

export function isProtectedTool(toolName: string): boolean {
  return PROTECTED_TOOL_SET.has(toolName);
}

function buildPeriodRange(year?: number, month?: number) {
  if (year === undefined && month === undefined) {
    return null;
  }

  const targetYear = year ?? new Date().getFullYear();
  if (month !== undefined) {
    const start = new Date(targetYear, month - 1, 1);
    const end = new Date(targetYear, month, 1);
    return { start, end, label: `${targetYear}-${String(month).padStart(2, "0")}` };
  }

  const start = new Date(targetYear, 0, 1);
  const end = new Date(targetYear + 1, 0, 1);
  return { start, end, label: `${targetYear}` };
}

function buildUserAndPeriodConditions(
  auth: McpAuthContext,
  year?: number,
  month?: number,
) {
  const conditions = [];
  if (auth.role !== "ADMIN") {
    conditions.push(eq(financialReports.userId, auth.userId));
  }

  const period = buildPeriodRange(year, month);
  if (period) {
    conditions.push(gte(financialReports.date, period.start));
    conditions.push(lt(financialReports.date, period.end));
  }

  return { conditions, periodLabel: period?.label ?? "ALL" };
}

function jsonToolResult(payload: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function unauthorizedToolResult() {
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: "Authentication required. Please sign in via OAuth first.",
      },
    ],
  };
}

export function createMcpServer(auth: McpAuthContext | null): McpServer {
  const server = new McpServer({
    name: "finance-reporting-mcp",
    version: "1.0.0",
  });

  server.registerTool(
    "get_app_info",
    {
      title: "Info Platform Finance Reporting",
      description:
        "Memberikan informasi singkat tentang platform Finance Reporting dan daftar tool MCP yang tersedia. Gunakan tool ini saat user bertanya 'aplikasi ini bisa apa' atau ingin mengenal fitur sistem.",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
      },
    },
    async () => {
      return jsonToolResult({
        platform: "Finance Reporting (Koding Keliling)",
        description:
          "Platform pelaporan dan ringkasan keuangan perusahaan untuk mencatat pemasukan (INCOME), pengeluaran (EXPENSE), memantau status persetujuan laporan, dan menganalisis arus kas.",
        authenticated: Boolean(auth),
        currentUser: auth
          ? { id: auth.userId, email: auth.email, name: auth.name, role: auth.role }
          : null,
        supportedReportTypes: reportTypeEnum.enumValues,
        supportedStatuses: reportStatusEnum.enumValues,
        supportedCategories: reportCategoryEnum.enumValues,
        tools: [
          {
            name: "get_app_info",
            access: "public",
            description: "Info platform dan daftar tool yang tersedia.",
          },
          {
            name: "list_reports",
            access: "protected (OAuth)",
            description:
              "Melihat daftar laporan keuangan dengan filter periode (tahun/bulan), tipe, status, kategori, dan limit.",
          },
          {
            name: "get_financial_summary",
            access: "protected (OAuth)",
            description:
              "Ringkasan total pemasukan, pengeluaran, laba/rugi bersih, dan breakdown per kategori/status.",
          },
          {
            name: "create_report",
            access: "protected (OAuth)",
            description: "Membuat laporan keuangan baru (pemasukan atau pengeluaran).",
          },
        ],
      });
    },
  );

  server.registerTool(
    "list_reports",
    {
      title: "Daftar Laporan Keuangan",
      description:
        "Mengambil daftar laporan keuangan dari database dengan filter opsional periode (tahun/bulan), tipe, status, kategori, dan limit. Gunakan saat user ingin melihat atau mencari daftar laporan keuangan. Read-only.",
      inputSchema: {
        year: z
          .number()
          .int()
          .min(2000)
          .max(2100)
          .optional()
          .describe("Tahun laporan, misalnya 2026"),
        month: z
          .number()
          .int()
          .min(1)
          .max(12)
          .optional()
          .describe("Bulan laporan (1-12)"),
        type: z
          .enum(reportTypeEnum.enumValues)
          .optional()
          .describe("Tipe laporan: INCOME atau EXPENSE"),
        status: z
          .enum(reportStatusEnum.enumValues)
          .optional()
          .describe("Status laporan: DRAFT, SUBMITTED, APPROVED, atau REJECTED"),
        category: z
          .enum(reportCategoryEnum.enumValues)
          .optional()
          .describe("Kategori laporan keuangan"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(20)
          .describe("Jumlah maksimal data yang diambil (1-100, default 20)"),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ year, month, type, status, category, limit }) => {
      if (!auth) return unauthorizedToolResult();

      const { conditions, periodLabel } = buildUserAndPeriodConditions(
        auth,
        year,
        month,
      );

      if (type) conditions.push(eq(financialReports.type, type));
      if (status) conditions.push(eq(financialReports.status, status));
      if (category) conditions.push(eq(financialReports.category, category));

      const reports = await db.query.financialReports.findMany({
        where: conditions.length ? and(...conditions) : undefined,
        with: {
          user: {
            columns: { id: true, name: true, email: true },
          },
        },
        orderBy: desc(financialReports.date),
        limit,
      });

      return jsonToolResult({
        scope: auth.role === "ADMIN" ? "ALL_USERS (ADMIN)" : "OWN_REPORTS",
        period: periodLabel,
        count: reports.length,
        reports,
      });
    },
  );

  server.registerTool(
    "get_financial_summary",
    {
      title: "Ringkasan Keuangan",
      description:
        "Menghitung ringkasan total pendapatan (INCOME), total pengeluaran (EXPENSE), laba/rugi bersih, dan rincian per kategori & status untuk periode tertentu atau keseluruhan. Gunakan saat user meminta rekap atau ringkasan keuangan. Read-only.",
      inputSchema: {
        year: z
          .number()
          .int()
          .min(2000)
          .max(2100)
          .optional()
          .describe("Tahun periode ringkasan, misalnya 2026"),
        month: z
          .number()
          .int()
          .min(1)
          .max(12)
          .optional()
          .describe("Bulan periode ringkasan (1-12)"),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ year, month }) => {
      if (!auth) return unauthorizedToolResult();

      const { conditions, periodLabel } = buildUserAndPeriodConditions(
        auth,
        year,
        month,
      );
      const whereClause = conditions.length ? and(...conditions) : undefined;

      const [countRows, typeSums, categorySums, statusCounts] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(financialReports)
          .where(whereClause),
        db
          .select({
            type: financialReports.type,
            total: sql<number>`coalesce(sum(${financialReports.amount}), 0)::double precision`,
          })
          .from(financialReports)
          .where(whereClause)
          .groupBy(financialReports.type),
        db
          .select({
            category: financialReports.category,
            total: sql<number>`coalesce(sum(${financialReports.amount}), 0)::double precision`,
            count: sql<number>`count(*)::int`,
          })
          .from(financialReports)
          .where(whereClause)
          .groupBy(financialReports.category),
        db
          .select({
            status: financialReports.status,
            count: sql<number>`count(*)::int`,
          })
          .from(financialReports)
          .where(whereClause)
          .groupBy(financialReports.status),
      ]);

      const totalIncome =
        typeSums.find((row) => row.type === "INCOME")?.total ?? 0;
      const totalExpense =
        typeSums.find((row) => row.type === "EXPENSE")?.total ?? 0;
      const netBalance = totalIncome - totalExpense;

      return jsonToolResult({
        scope: auth.role === "ADMIN" ? "ALL_USERS (ADMIN)" : "OWN_REPORTS",
        period: periodLabel,
        totalReports: countRows[0]?.count ?? 0,
        totalIncome,
        totalExpense,
        netBalance,
        byCategory: categorySums,
        byStatus: statusCounts,
      });
    },
  );

  server.registerTool(
    "create_report",
    {
      title: "Buat Laporan Keuangan",
      description:
        "Membuat laporan keuangan baru (INCOME atau EXPENSE) di database dan mengembalikan data yang baru dibuat. Gunakan saat user ingin mencatat atau menambahkan laporan keuangan baru.",
      inputSchema: {
        title: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .describe("Judul laporan keuangan"),
        type: z
          .enum(reportTypeEnum.enumValues)
          .describe("Jenis laporan: INCOME (pemasukan) atau EXPENSE (pengeluaran)"),
        amount: z
          .number()
          .positive()
          .describe("Jumlah nominal (angka positif)"),
        date: z
          .string()
          .optional()
          .describe("Tanggal laporan (YYYY-MM-DD atau ISO string, default hari ini)"),
        description: z
          .string()
          .optional()
          .describe("Deskripsi tambahan laporan"),
        category: z
          .enum(reportCategoryEnum.enumValues)
          .optional()
          .describe("Kategori laporan"),
        status: z
          .enum(reportStatusEnum.enumValues)
          .default("DRAFT")
          .describe("Status laporan (default: DRAFT)"),
        notes: z.string().optional().describe("Catatan internal laporan"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
    },
    async ({ title, type, amount, date, description, category, status, notes }) => {
      if (!auth) return unauthorizedToolResult();

      const reportDate = date ? new Date(date) : new Date();
      if (Number.isNaN(reportDate.getTime())) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Format tanggal tidak valid: "${date}". Gunakan format YYYY-MM-DD atau ISO 8601.`,
            },
          ],
        };
      }

      const [created] = await db
        .insert(financialReports)
        .values({
          id: createId(),
          title,
          description: description ?? null,
          type,
          amount,
          date: reportDate,
          status,
          category: category ?? null,
          userId: auth.userId,
          notes: notes ?? null,
        })
        .returning();

      return jsonToolResult({
        message: "Laporan keuangan berhasil dibuat.",
        report: created,
      });
    },
  );

  return server;
}
