import { Router } from "express";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import type { AppDeps } from "../../app";
import { authenticate } from "../../auth/middleware";
import { notifications } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { ensureReminders } from "./reminders";

/** How many of the newest notifications the bell shows. */
export const NOTIFICATIONS_SHOWN = 30;

export function notificationsRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();

  router.get("/notifications", authenticate(deps), async (req, res) => {
    const userId = req.user!.id;
    if (req.user!.role === "patient") {
      // Reminders are a convenience: a failure here must not hide the user's other notifications.
      try {
        await ensureReminders(db, userId, deps.now());
      } catch (err) {
        console.warn(`reminders: ${err instanceof Error ? err.message : "failed"}`);
      }
    }
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(NOTIFICATIONS_SHOWN);
    const [{ unread }] = await db
      .select({ unread: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    res.json({
      unreadCount: unread,
      items: rows.map((n) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        link: n.link,
        read: n.readAt !== null,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  });

  router.post("/notifications/read-all", authenticate(deps), async (req, res) => {
    await db
      .update(notifications)
      .set({ readAt: deps.now() })
      .where(and(eq(notifications.userId, req.user!.id), isNull(notifications.readAt)));
    res.status(204).end();
  });

  router.post("/notifications/:id/read", authenticate(deps), async (req, res) => {
    const id = String(req.params.id);
    const notFound = new HttpError(404, "not_found", "Notification not found");
    if (!isUuid(id)) throw notFound;
    const [row] = await db
      .select({ readAt: notifications.readAt })
      .from(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.user!.id)));
    if (!row) throw notFound;
    if (row.readAt === null) {
      await db.update(notifications).set({ readAt: deps.now() }).where(eq(notifications.id, id));
    }
    res.status(204).end();
  });

  return router;
}
