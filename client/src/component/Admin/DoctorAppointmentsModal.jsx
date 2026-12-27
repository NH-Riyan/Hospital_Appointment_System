import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { HiOutlineXMark } from "react-icons/hi2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import DoctorAvatar from "../Appointment/DoctorAvatar";
import Pagination from "./Pagination";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "../UI";
import { apiErrorMessage, formatDateLabel } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE, displayStatus } from "../../utils/appointments";
import { visitTypeLabel } from "../../utils/appointmentDisplay";
import { doctorDisplayName } from "../../utils/doctorName";
import { formatSerial } from "../../utils/serial";

const MODAL_PAGE_SIZE = 20;

function SerialChip({ serialNo }) {
  return (
    <span className="inline-flex items-center justify-center min-w-[40px] h-8 px-2 rounded-[8px] bg-brand-soft text-brand text-sm font-semibold tabular-nums shrink-0">
      {formatSerial(serialNo)}
    </span>
  );
}

/**
 * Native <dialog> listing one doctor's appointments in the selected range, by visit date and serial.
 * Render with key={doctor.doctorId} so the page resets for each doctor.
 */
const DoctorAppointmentsModal = ({ doctor, from, to, rangeLabel, onClose }) => {
  const axiosSecure = useAxiosSecure();
  const dialogRef = useRef(null);
  const [page, setPage] = useState(1);
  const multiDay = from !== to;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (doctor && !dialog.open) dialog.showModal();
    if (!doctor && dialog.open) dialog.close();
  }, [doctor]);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["adminDoctorRangeAppointments", doctor?.doctorId, from, to, page],
    enabled: Boolean(doctor),
    queryFn: async () =>
      (
        await axiosSecure.get("/admin/appointments/history", {
          params: { doctorId: doctor.doctorId, from, to, order: "visit", page, limit: MODAL_PAGE_SIZE },
        })
      ).data,
    placeholderData: (prev) => prev,
  });

  const items = data?.items || [];
  const chips = doctor
    ? [
        ["Upcoming", doctor.booked, STATUS_TONE.booked],
        ["Completed", doctor.completed, STATUS_TONE.completed],
        ["Cancelled", doctor.cancelled, STATUS_TONE.cancelled],
        ["No-show", doctor.noShow, STATUS_TONE.no_show],
      ].filter(([, n]) => n > 0)
    : [];

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="doctor-appointments-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) dialogRef.current.close();
      }}
    >
      {doctor && (
        <div className="modal-box w-11/12 max-w-5xl h-[85vh] max-h-[85vh] flex flex-col bg-surface border border-line rounded-[14px] p-0 text-ink shadow-[0_12px_32px_rgb(16_42_46/0.16)]">
          <div className="p-5 sm:p-6 border-b border-line space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <DoctorAvatar doctor={doctor} size="md" />
                <div className="min-w-0">
                  <h2 id="doctor-appointments-title" className="app-section-title truncate">
                    {doctorDisplayName(doctor.name)}
                  </h2>
                  <p className="text-sm text-muted truncate tabular-nums">
                    {doctor.specialty ? `${doctor.specialty} · ` : ""}
                    {rangeLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="app-action app-action-secondary app-action-sm shrink-0"
                aria-label="Close"
              >
                <HiOutlineXMark className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink tabular-nums">
                {doctor.total} appointment{doctor.total === 1 ? "" : "s"}
              </span>
              {chips.map(([label, n, tone]) => (
                <StatusBadge key={label} tone={tone}>
                  {label} {n}
                </StatusBadge>
              ))}
            </div>
          </div>

          <div className="overflow-y-auto p-5 sm:p-6 pt-3 sm:pt-3">
            {isLoading ? (
              <LoadingState label="Loading appointments" />
            ) : isError ? (
              <ErrorState
                title="Failed to load appointments"
                description={apiErrorMessage(error, "Check your connection and try again.")}
                onRetry={refetch}
              />
            ) : items.length === 0 ? (
              <EmptyState title="No appointments" description="This doctor has no appointments in this range." />
            ) : (
              <div className={isFetching ? "opacity-70 transition-opacity" : "transition-opacity"}>
                <div className="hidden md:block app-table-wrap app-table-filled">
                  <table>
                    <thead>
                      <tr>
                        <th>Serial</th>
                        {multiDay && <th>Date</th>}
                        <th>Patient</th>
                        <th>Type</th>
                        <th>Booked by</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <SerialChip serialNo={item.serialNo} />
                          </td>
                          {multiDay && (
                            <td className="text-sm text-ink whitespace-nowrap tabular-nums">{formatDateLabel(item.date)}</td>
                          )}
                          <td>
                            <p className="font-semibold text-sm text-ink">{item.patient?.name}</p>
                            <p className="text-xs text-muted tabular-nums">{item.patient?.patientCode}</p>
                          </td>
                          <td className="text-sm text-ink whitespace-nowrap">{visitTypeLabel(item.type)}</td>
                          <td className="text-sm text-ink">{item.bookedBy?.name || "—"}</td>
                          <td>
                            <StatusBadge tone={STATUS_TONE[displayStatus(item)]}>
                              {STATUS_LABEL[displayStatus(item)] || item.status}
                            </StatusBadge>
                            {item.status === "cancelled" && item.cancelReason && (
                              <p className="text-xs text-muted mt-1 max-w-[16rem] break-words">{item.cancelReason}</p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="md:hidden divide-y divide-line" role="list">
                  {items.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 py-3">
                      <SerialChip serialNo={item.serialNo} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-ink truncate">{item.patient?.name}</p>
                        <p className="text-xs text-muted tabular-nums truncate">
                          {multiDay ? `${formatDateLabel(item.date)} · ` : ""}
                          {item.patient?.patientCode} · {visitTypeLabel(item.type)}
                        </p>
                      </div>
                      <StatusBadge tone={STATUS_TONE[displayStatus(item)]}>
                        {STATUS_LABEL[displayStatus(item)] || item.status}
                      </StatusBadge>
                    </li>
                  ))}
                </ul>
                <Pagination
                  page={data.page}
                  limit={data.limit}
                  total={data.total}
                  disabled={isFetching}
                  onPageChange={setPage}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
};

export default DoctorAppointmentsModal;
