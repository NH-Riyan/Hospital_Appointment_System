import type { Db } from "../../db/client";
import { notifications } from "../../db/schema";

type Writer = Pick<Db, "insert">;

export type NewNotification = {
  userId: string;
  kind: (typeof notifications.$inferInsert)["kind"];
  title: string;
  body?: string | null;
  link?: string | null;
};

/** Stores in-app notifications; pass a transaction to keep them with the change they describe. */
export async function notify(db: Writer, items: NewNotification[]): Promise<void> {
  if (items.length === 0) return;
  await db.insert(notifications).values(
    items.map((n) => ({ userId: n.userId, kind: n.kind, title: n.title, body: n.body ?? null, link: n.link ?? null })),
  );
}

/** "Saturday, 26 December" for a YYYY-MM-DD date. */
export function visitDateLabel(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}
