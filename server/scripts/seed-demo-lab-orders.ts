/**
 * Creates demo lab orders for the demo patients (made by seed-demo-appointments.ts), to try the lab staff pages.
 *
 *   npx tsx scripts/seed-demo-lab-orders.ts             3 waiting for payment, 3 paid, 3 completed (with a PDF report), 3 cancelled
 *   npx tsx scripts/seed-demo-lab-orders.ts --remove    delete every demo patient's lab orders and their reports
 *
 * Completed orders get a small generated PDF uploaded to the same file storage as real reports.
 */
import { and, asc, eq, inArray, like } from "drizzle-orm";
import { requireConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { labOrders, labTests, medicalRecords, patients, users } from "../src/db/schema";
import { allLabTests, deriveLabReportCategory, deriveLabReportTitle } from "../src/modules/lab-orders/catalog";
import { cloudinaryStorage } from "../src/storage/storage";

type Status = "pending" | "paid" | "completed" | "cancelled";
const PLAN: Status[] = ["pending", "pending", "pending", "paid", "paid", "paid", "completed", "completed", "completed", "cancelled", "cancelled", "cancelled"];
const METHODS = ["cash", "bkash", "card"] as const;

/** A one-page PDF with a few lines of text, built by hand so the script needs no PDF library. */
function makePdf(lines: string[]): Buffer {
  const esc = (t: string) => t.replace(/[\\()]/g, (c) => `\\${c}`);
  const text = lines.map((l, i) => `BT /F1 ${i === 0 ? 18 : 12} Tf 60 ${760 - i * 26} Td (${esc(l)}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

async function main() {
  const remove = process.argv.includes("--remove");
  const { db, pool } = createDb(requireConfig("DATABASE_URL"));
  const storage = cloudinaryStorage();
  try {
    const demo = await db
      .select({ id: patients.id, fullName: patients.fullName, uid: users.firebaseUid })
      .from(patients)
      .innerJoin(users, eq(users.id, patients.accountUserId))
      .where(like(users.firebaseUid, "demo-patient-%"))
      .orderBy(asc(users.firebaseUid));

    if (remove) {
      const ids = demo.map((p) => p.id);
      if (!ids.length) return console.log("No demo patients.");
      const orders = await db.select({ id: labOrders.id }).from(labOrders).where(inArray(labOrders.patientId, ids));
      const orderIds = orders.map((o) => o.id);
      if (orderIds.length) {
        const recs = await db.delete(medicalRecords).where(inArray(medicalRecords.labOrderId, orderIds)).returning({ key: medicalRecords.fileKey });
        for (const r of recs) await storage.remove(r.key).catch((e: unknown) => console.error("could not remove file", r.key, e));
        await db.delete(labOrders).where(inArray(labOrders.id, orderIds));
      }
      return console.log(`Removed ${orderIds.length} demo lab order(s).`);
    }

    if (demo.length < PLAN.length) {
      throw new Error(`Need ${PLAN.length} demo patients, found ${demo.length}. Run seed-demo-appointments.ts --count 15 first.`);
    }
    const [staff] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "staff"), eq(users.isActive, true)))
      .limit(1);
    if (!staff) throw new Error("No active lab staff account to record as the payment taker.");
    const catalog = (await db.select().from(labTests).where(eq(labTests.isActive, true)).orderBy(asc(labTests.code))).map((t) => ({
      code: t.code,
      name: t.name,
      price: t.price,
    }));
    if (catalog.length < 2) throw new Error("The lab test catalog needs at least 2 active tests.");
    const everyTest = await allLabTests(db);

    const now = Date.now();
    let made = 0;
    const used = new Set<string>();
    for (let i = 0; i < PLAN.length; i++) {
      const status = PLAN[i];
      const patient = demo[i];
      // One to three tests per order, rotating through the catalog.
      const tests = Array.from({ length: (i % 3) + 1 }, (_, k) => catalog[(i + k) % catalog.length]).filter(
        (t, k, all) => all.findIndex((x) => x.name === t.name) === k,
      );
      for (const t of tests) used.add(t.code);
      const total = tests.reduce((s, t) => s + t.price, 0);
      const createdAt = new Date(now - (PLAN.length - i) * 37 * 60_000);
      const paid = status === "paid" || status === "completed";
      const [order] = await db
        .insert(labOrders)
        .values({
          patientId: patient.id,
          tests,
          status: status === "completed" ? "paid" : status,
          createdAt,
          paidAt: paid ? new Date(createdAt.getTime() + 10 * 60_000) : null,
          paidAmount: paid ? total : null,
          paymentMethod: paid ? METHODS[i % 3] : null,
          paidBy: paid ? staff.id : null,
          cancelReason: status === "cancelled" ? "Patient did not come for the sample" : null,
        })
        .returning({ id: labOrders.id });

      if (status === "completed") {
        const title = deriveLabReportTitle(tests);
        const buffer = makePdf([
          "MediCare Laboratory - DEMO REPORT",
          `Patient: ${patient.fullName}`,
          `Tests: ${tests.map((t) => t.name).join(", ")}`,
          "All values within normal range.",
          "This is generated demo data, not a real report.",
        ]);
        const { key } = await storage.put({ buffer, mimeType: "application/pdf", originalName: "demo-report.pdf" }, `records/${patient.id}`);
        await db.transaction(async (tx) => {
          await tx.update(labOrders).set({ status: "completed", completedAt: new Date(createdAt.getTime() + 90 * 60_000) }).where(eq(labOrders.id, order.id));
          await tx.insert(medicalRecords).values({
            patientId: patient.id,
            category: deriveLabReportCategory(tests, everyTest),
            title,
            testDate: new Date(createdAt).toISOString().slice(0, 10),
            fileKey: key,
            mimeType: "application/pdf",
            sizeBytes: buffer.length,
            source: "hospital",
            uploadedByUserId: staff.id,
            labOrderId: order.id,
          });
        });
      }
      made++;
    }
    await db.update(labTests).set({ everOrdered: true }).where(inArray(labTests.code, [...used]));
    console.log(`Created ${made} demo lab orders: 3 waiting for payment, 3 paid, 3 completed, 3 cancelled.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
