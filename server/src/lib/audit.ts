import type { Request } from "express";
import type { Db } from "../db/client";
import { auditLogs } from "../db/schema";

export type AuditTargetType = "doctor" | "user" | "department" | "lab_order" | "lab_test" | "record" | "appointment" | "site_review";

export type AuditEntry = {
  action: string;
  targetType: AuditTargetType;
  targetId?: string | null;
  summary: string;
  metadata?: Record<string, unknown> | null;
};

function extractIp(req: Request): string | null {
  const raw = req.ip;
  if (!raw) return null;
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}

function extractUserAgent(req: Request): string | null {
  const raw = req.get("user-agent");
  if (!raw) return null;
  return raw.length > 300 ? raw.slice(0, 300) : raw;
}

/** Formats a doctor's name for human-readable audit summaries without duplicating "Dr.". */
export function auditDoctorName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "Doctor";
  return /^dr\.?(?:\s|$)/i.test(trimmed) ? trimmed : `Dr. ${trimmed}`;
}

/**
 * Records an admin/staff audit log entry after a mutating action succeeds.
 * Never throws so an audit logging failure cannot break the primary action.
 */
export async function recordAudit(db: Db, req: Request, entry: AuditEntry): Promise<void> {
  try {
    const actor = req.user;
    if (!actor) {
      console.error("audit: missing req.user for action", entry.action);
      return;
    }
    await db.insert(auditLogs).values({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      summary: entry.summary,
      metadata: entry.metadata ?? null,
      ip: extractIp(req),
      userAgent: extractUserAgent(req),
    });
  } catch (err) {
    console.error("audit: failed to record audit log", entry.action, err);
  }
}
