import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import { apiErrorMessage, formatDateLabel } from "../../utils/dhakaDate";
import { WAITLIST_QUERY_KEY, useJoinWaitlist, useLeaveWaitlist } from "./useWaitlist";

const WAITLIST_ERRORS = {
  day_not_full: "এই দিনে এখনো সিরিয়াল খালি আছে — সরাসরি বুক করুন",
  already_waiting: "আপনি এই দিনের ওয়েটলিস্টে আগেই আছেন",
  already_booked: "আপনি এই দিনে এই ডাক্তারের সিরিয়াল আগেই নিয়েছেন",
  waitlist_full: "এই দিনের ওয়েটলিস্ট পূর্ণ হয়ে গেছে",
  closed_for_today: "আজকের চেম্বার সময় শেষ",
  doctor_on_leave: "ডাক্তার এই দিনে ছুটিতে আছেন",
  not_working_day: "ডাক্তার এই দিনে বসেন না",
  outside_window: "এই ডাক্তার এত দিন আগে বুকিং নেন না",
  not_waiting: "এই ওয়েটলিস্ট এন্ট্রি আর সক্রিয় নেই",
};

const waitlistErrorMessage = (err) => {
  const code = err?.response?.data?.error?.code;
  if (code && WAITLIST_ERRORS[code]) return WAITLIST_ERRORS[code];
  return apiErrorMessage(err, "Could not update waitlist. Please try again.");
};

const firstNameOf = (fullName) => (fullName || "").trim().split(/\s+/)[0] || "";

const WaitlistDayPanel = ({
  doctorId,
  doctorName,
  date,
  patientId,
  patientName,
  isForMember = false,
  entries = [],
}) => {
  const queryClient = useQueryClient();
  const join = useJoinWaitlist();
  const leave = useLeaveWaitlist(doctorId);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
  }, [doctorId, date, patientId]);

  const entry =
    entries.find(
      (e) =>
        e.doctor?.id === doctorId &&
        e.date === date &&
        (patientId ? e.patient?.id === patientId : e.patient?.relation === "self"),
    ) || null;

  if (entry?.status === "offered") {
    return null;
  }

  const first = firstNameOf(patientName);
  const dateLabel = formatDateLabel(date);
  const pending = join.isPending || leave.isPending;

  const refreshAfterConflict = (err) => {
    const code = err?.response?.data?.error?.code;
    if (code && WAITLIST_ERRORS[code]) {
      queryClient.invalidateQueries({ queryKey: WAITLIST_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ["doctor", doctorId] });
    }
  };

  const handleJoin = () => {
    if (pending) return;
    setError("");
    const payload = { doctorId, date };
    if (isForMember && patientId) {
      payload.patientId = patientId;
    }
    join.mutate(payload, {
      onError: (err) => {
        setError(waitlistErrorMessage(err));
        refreshAfterConflict(err);
      },
    });
  };

  const handleLeave = async () => {
    if (!entry || pending) return;
    const result = await Swal.fire({
      title: `Leave the waitlist for ${dateLabel}?`,
      text: isForMember && first ? `${first} will lose this spot in line.` : "You will lose your spot in line.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Yes, leave",
      cancelButtonText: "Stay in line",
    });
    if (!result.isConfirmed) return;

    setError("");
    leave.mutate(entry.id, {
      onError: (err) => {
        setError(waitlistErrorMessage(err));
        refreshAfterConflict(err);
      },
    });
  };

  return (
    <div
      className="app-panel-soft p-4 space-y-3"
      aria-label={`Waitlist for ${doctorName || "doctor"} on ${dateLabel}`}
      aria-live="polite"
    >
      {entry?.status === "waiting" ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-[15px] font-semibold text-ink tabular-nums">
              {entry.position != null
                ? isForMember && first
                  ? `${first} is #${entry.position} in line`
                  : `You are #${entry.position} in line`
                : isForMember && first
                  ? `${first} is on the waitlist`
                  : "You are on the waitlist"}
            </p>
            <p className="text-[13px] text-muted">
              We will notify you when a serial opens.
            </p>
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={handleLeave}
            className="app-action app-action-sm app-action-secondary shrink-0 w-full sm:w-auto"
          >
            {leave.isPending ? "Leaving…" : "Leave waitlist"}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-[15px] font-semibold text-ink">
              All serials are taken on {dateLabel}
            </p>
            <p className="text-[13px] text-muted">
              Join the waitlist. If someone cancels, the first person in line gets 30 minutes to book the freed serial.
            </p>
          </div>
          <div>
            <button
              type="button"
              disabled={pending}
              onClick={handleJoin}
              className="app-action w-full sm:w-auto"
            >
              {join.isPending
                ? "Joining…"
                : isForMember && first
                  ? `Join waitlist for ${first}`
                  : "Join waitlist"}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="app-notice app-notice-danger" role="alert" aria-live="assertive">
          {error}
        </div>
      )}
    </div>
  );
};

export default WaitlistDayPanel;
