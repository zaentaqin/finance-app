import { config as loadEnv } from "dotenv";
import bcrypt from "bcryptjs";
import { createId } from "@paralleldrive/cuid2";
import { and, eq } from "drizzle-orm";

// Load .env.local then .env without overriding already-set process.env variables
loadEnv({ path: ".env.local" });
loadEnv();

async function main() {
  const { db, users, financialReports } = await import("./index");
  console.log("🌱 Seeding finance-app...");

  const email = "admin@kodingkeliling.com";
  const hashedPassword = await bcrypt.hash("Password123%", 10);

  const existing = await db.query.users.findFirst({
    where: eq(users.email, email),
  });

  let adminId: string;
  if (existing) {
    await db
      .update(users)
      .set({
        password: hashedPassword,
        name: "Admin Koding Keliling",
        role: "ADMIN",
      })
      .where(eq(users.id, existing.id));
    adminId = existing.id;
    console.log(`  ✓ Admin diperbarui: ${email}`);
  } else {
    adminId = createId();
    await db.insert(users).values({
      id: adminId,
      email,
      name: "Admin Koding Keliling",
      password: hashedPassword,
      role: "ADMIN",
    });
    console.log(`  ✓ Admin dibuat: ${email}`);
  }

  const now = new Date();
  const sampleReports = [
    {
      title: "Pembayaran Proyek Aplikasi Web Enterprise",
      description: "Termin pelunasan pengembangan sistem pelaporan keuangan",
      type: "INCOME" as const,
      amount: 45000000,
      date: new Date(now.getFullYear(), now.getMonth(), 2),
      status: "APPROVED" as const,
      category: "INVESTASI" as const,
      notes: "Transfer bank BCA - lunas",
    },
    {
      title: "Jasa Konsultasi Arsitektur Cloud & API",
      description: "Audit infrastruktur dan optimasi database PostgreSQL",
      type: "INCOME" as const,
      amount: 18500000,
      date: new Date(now.getFullYear(), now.getMonth(), 5),
      status: "APPROVED" as const,
      category: "OPERASIONAL" as const,
      notes: "Invoice #INV-2026-014",
    },
    {
      title: "Gaji & Tunjangan Tim Engineering",
      description: "Pembayaran payroll bulanan tim pengembang",
      type: "EXPENSE" as const,
      amount: 22000000,
      date: new Date(now.getFullYear(), now.getMonth(), 1),
      status: "APPROVED" as const,
      category: "GAJI_TUNJANGAN" as const,
      notes: "Payroll bulanan rutin",
    },
    {
      title: "Sewa Server & Hosting DomaiNesia",
      description: "Biaya server Node.js, PostgreSQL, dan domain tahunan",
      type: "EXPENSE" as const,
      amount: 3500000,
      date: new Date(now.getFullYear(), now.getMonth(), 4),
      status: "APPROVED" as const,
      category: "INFRASTRUKTUR" as const,
      notes: "Perpanjangan layanan hosting",
    },
    {
      title: "Kampanye Digital Marketing Q4",
      description: "Iklan media sosial dan konten edukasi produk",
      type: "EXPENSE" as const,
      amount: 5000000,
      date: new Date(now.getFullYear(), now.getMonth(), 7),
      status: "SUBMITTED" as const,
      category: "MARKETING" as const,
      notes: "Menunggu persetujuan akhir",
    },
    {
      title: "Setoran Pajak PPh Badan Bulanan",
      description: "Estimasi kewajiban pajak bulanan perusahaan",
      type: "EXPENSE" as const,
      amount: 2750000,
      date: new Date(now.getFullYear(), now.getMonth(), 9),
      status: "DRAFT" as const,
      category: "PAJAK" as const,
      notes: "Draft laporan pajak",
    },
  ];

  let createdCount = 0;
  for (const item of sampleReports) {
    const existingReport = await db.query.financialReports.findFirst({
      where: and(
        eq(financialReports.userId, adminId),
        eq(financialReports.title, item.title),
      ),
    });

    if (!existingReport) {
      await db.insert(financialReports).values({
        id: createId(),
        userId: adminId,
        ...item,
      });
      createdCount++;
    }
  }

  console.log(
    `  ✓ Contoh FinancialReport untuk admin: ${createdCount} baru ditambahkan (total ${sampleReports.length} template)`,
  );
  console.log(
    "  ✓ Kategori: GAJI_TUNJANGAN, OPERASIONAL, MARKETING, INFRASTRUKTUR, PAJAK, INVESTASI, LAIN_LAIN",
  );
  console.log("✅ Seeding selesai!");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
