import { useEffect, useState } from "react";
import { Link } from "react-router";
import Swal from "../../utils/swal";
import DoctorAvatar from "../Appointment/DoctorAvatar";
import { StatusBadge } from "../UI";
import { apiErrorMessage, formatDateLabel } from "../../utils/dhakaDate";
import { doctorDisplayName } from "../../utils/doctorName";
import { minutesLeft, useLeaveWaitlist, useMyWaitlist } from "./useWaitlist";
import useT from "../../i18n/useT";

const LEAVE_ERRORS = {
  not_waiting: "এই ওয়েটলিস্ট এন্ট্রি আর সক্রিয় নেই",
};

const firstNameOf = (name) => (name || "").trim().split(/\s+/)[0] || "";

const MyWaitlist = () => {
  const { t } = useT();
  const { entries, isLoading, isError } = useMyWaitlist();
  const leave = useLeaveWaitlist();
  const [leavingId, setLeavingId] = useState(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const hasOffered = entries.some((entry) => entry.status === "offered");

  useEffect(() => {
    if (!hasOffered) return undefined;
    const interval = window.setInterval(() => {
      setNow(Date.now());
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [hasOffered]);

  if (isLoading || isError || entries.length === 0) {
    return null;
  }

  const handleLeave = async (entry) => {
    if (leave.isPending) return;
    const dateLabel = formatDateLabel(entry.date);
    const result = await Swal.fire({
      title: t("Leave the waitlist for {date}?", { date: dateLabel }),
      text: entry.status === "offered"
        ? t("Your held serial will pass to the next person in line.")
        : t("You will lose your spot in line."),
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: t("Yes, leave"),
      cancelButtonText: t("Stay in line"),
    });
    if (!result.isConfirmed) return;

    setError("");
    setLeavingId(entry.id);
    leave.mutate(
      { id: entry.id, doctorId: entry.doctor?.id },
      {
        onError: (err) => {
          const code = err?.response?.data?.error?.code;
          setError(
            (code && LEAVE_ERRORS[code]) ||
              apiErrorMessage(err, t("Could not leave the waitlist. Please try again.")),
          );
        },
        onSettled: () => setLeavingId(null),
      },
    );
  };

  return (
    <section className="space-y-3 max-w-5xl" aria-labelledby="my-waitlist-heading">
      <h2 id="my-waitlist-heading" className="app-section-title text-base">
        {t("Waitlist")}
      </h2>

      {error && (
        <div className="app-notice app-notice-danger" role="alert" aria-live="assertive">
          {error}
        </div>
      )}

      <ul className="app-surface divide-y divide-line overflow-hidden" role="list">
        {entries.map((entry) => {
          const docName = doctorDisplayName(entry.doctor?.name);
          const dateLabel = formatDateLabel(entry.date);
          const isForMember = Boolean(entry.patient?.relation && entry.patient.relation !== "self");
          const memberFirst = isForMember ? firstNameOf(entry.patient?.name) : "";
          const isOffered = entry.status === "offered";
          const mins = isOffered ? minutesLeft(entry.offerExpiresAt, now) : 0;
          const isLeavingThis = leave.isPending && leavingId === entry.id;
          const bookHref = `/makeappointment/${entry.doctor?.id}?date=${entry.date}&patient=${entry.patient?.id}`;

          return (
            <li
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1 basis-[220px]">
                <DoctorAvatar doctor={entry.doctor} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="text-[15px] font-semibold text-ink truncate">
                      {docName}
                    </p>
                    {memberFirst && (
                      <StatusBadge tone="neutral">{t("For {name}", { name: memberFirst })}</StatusBadge>
                    )}
                  </div>
                  <p className="text-[13px] text-muted truncate">
                    {entry.doctor?.specialty ? `${entry.doctor.specialty} · ` : ""}
                    <span className="tabular-nums">{dateLabel}</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 max-w-full">
                {isOffered ? (
                  <>
                    <StatusBadge tone="success">
                      <span className="tabular-nums">{t("Serial held · {n} min left", { n: mins })}</span>
                    </StatusBadge>
                    <Link to={bookHref} className="app-action app-action-sm min-h-[40px]">
                      {t("Book now")}
                    </Link>
                  </>
                ) : (
                  <StatusBadge tone="neutral">
                    <span className="tabular-nums">
                      {entry.position != null ? t("#{pos} in line", { pos: entry.position }) : t("Waiting")}
                    </span>
                  </StatusBadge>
                )}

                <button
                  type="button"
                  disabled={leave.isPending}
                  onClick={() => handleLeave(entry)}
                  className="inline-flex items-center justify-center min-h-[40px] px-3 rounded-[10px] text-sm font-semibold text-muted hover:text-danger hover:bg-danger-soft/60 disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  {isLeavingThis ? t("Leaving…") : t("Leave")}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default MyWaitlist;
