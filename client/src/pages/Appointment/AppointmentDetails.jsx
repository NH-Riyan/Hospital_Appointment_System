import { useState } from "react";
import { useParams, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import { HiOutlineCalendar, HiOutlineUser, HiOutlineDocumentText } from "react-icons/hi2";
import { MdVerified } from "react-icons/md";
import { RiStethoscopeLine } from "react-icons/ri";
import { ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import DoctorAppointmentActions from "../../component/Doctor/DoctorAppointmentActions";
import { apiErrorMessage, formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE, canCancelAppointment } from "../../utils/appointments";
import { categoryLabel } from "../../utils/records";

const AppointmentDetails = () => {
  const { me } = useMe();
  const role = me?.role;
  const { id } = useParams();
  const navigate = useNavigate();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [cancelError, setCancelError] = useState("");

  const { data: appointment, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["appointment", id],
    queryFn: async () => (await axiosSecure.get(`/appointments/${id}`)).data,
  });

  const cancel = useMutation({
    mutationFn: async () => (await axiosSecure.post(`/appointments/${id}/cancel`)).data,
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ["patientAppointments"] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      queryClient.invalidateQueries({ queryKey: ["records"] });
      queryClient.invalidateQueries({ queryKey: ["doctor"] });
      await Swal.fire({
        title: "Cancelled",
        text: "Your appointment has been cancelled.",
        icon: "success",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => {
      setCancelError(apiErrorMessage(err, "Failed to cancel the appointment."));
      // 409 cannot_cancel means our view was stale: refresh it.
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
    },
  });

  const handleCancel = async () => {
    setCancelError("");
    const result = await Swal.fire({
      title: "Cancel appointment?",
      text: "Are you sure you want to cancel this appointment? Your serial number will not be reused.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Yes, cancel it",
      cancelButtonText: "No, keep it",
    });
    if (result.isConfirmed) cancel.mutate();
  };

  if (isLoading) return <LoadingState label="Loading appointment" />;

  if (isError || !appointment) {
    const notFound = error?.response?.status === 404 || error?.response?.status === 403;
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content space-y-4">
          <ErrorState
            title={notFound ? "Appointment not found" : "Failed to load appointment details"}
            description={apiErrorMessage(error, "Check your connection and try again.")}
            onRetry={notFound ? undefined : refetch}
          />
          <div>
            <button type="button" onClick={() => navigate(-1)} className="app-action app-action-secondary">
              Go back
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { date, status, notes, fee, estimatedTime, serialNo, type, doctor, patient, records, createdAt } = appointment;
  const showCancel = role === "patient" && canCancelAppointment(appointment);

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Appointment details"
          description="View full information about this booking."
          action={<StatusBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status] || status}</StatusBadge>}
        />

        <section className="app-surface p-5 sm:p-6 space-y-6">
          <h2 className="app-section-title flex items-center gap-2">
            <HiOutlineCalendar className="w-5 h-5 text-brand shrink-0" aria-hidden="true" />
            Appointment summary
          </h2>

          <dl className="app-stats">
            <div className="app-stat">
              <dt>Serial</dt>
              <dd>{serialNo}</dd>
            </div>
            <div className="app-stat">
              <dt>Date</dt>
              <dd style={{ fontSize: "1rem", fontWeight: 600 }}>{formatDateLabel(date)}</dd>
            </div>
            <div className="app-stat">
              <dt>Est. time</dt>
              <dd style={{ fontSize: "1rem", fontWeight: 600 }}>{estimatedTime || "To be announced"}</dd>
            </div>
            <div className="app-stat">
              <dt>Fee</dt>
              <dd>{formatTaka(fee)}</dd>
            </div>
            <div className="app-stat">
              <dt>Type</dt>
              <dd style={{ fontSize: "1rem", fontWeight: 600 }}>
                {type === "report_review" ? "Report review" : "Consultation"}
              </dd>
            </div>
            <div className="app-stat">
              <dt>Booked at</dt>
              <dd className="text-muted" style={{ fontSize: "0.875rem", fontWeight: 500 }}>{new Date(createdAt).toLocaleString()}</dd>
            </div>
          </dl>

          {notes && (
            <div className="pt-5 border-t border-line space-y-2">
              <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
                <HiOutlineDocumentText className="w-4 h-4 text-warn shrink-0" aria-hidden="true" />
                Patient notes
              </h3>
              <div className="app-notice app-notice-warning leading-relaxed whitespace-pre-wrap">
                {notes}
              </div>
            </div>
          )}

          <div className="pt-5 border-t border-line space-y-3">
            <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
              <HiOutlineDocumentText className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
              Attached records
            </h3>
            {records.length === 0 ? (
              <p className="text-sm text-muted">No records were attached to this appointment.</p>
            ) : (
              <ul className="divide-y divide-line border border-line rounded-lg bg-white">
                {records.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 flex-wrap">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink break-words">{r.title}</p>
                      <p className="text-xs text-muted mt-0.5">
                        {categoryLabel(r.category)}
                        {r.testDate ? ` · ${r.testDate}` : ""}
                      </p>
                    </div>
                    <OpenRecordButton recordId={r.id} className="app-action app-action-secondary app-action-sm">
                      View
                    </OpenRecordButton>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="app-surface p-5 sm:p-6 space-y-4">
            <h2 className="app-section-title flex items-center gap-2">
              <RiStethoscopeLine className="w-5 h-5 text-brand shrink-0" aria-hidden="true" />
              Doctor information
            </h2>
            <div className="flex items-center gap-4">
              {doctor.photoUrl ? (
                <img
                  src={doctor.photoUrl}
                  alt={doctor.name}
                  className="w-16 h-16 rounded-full object-cover border border-line shrink-0"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="w-16 h-16 rounded-full bg-brand-soft text-brand flex items-center justify-center text-xl font-bold shrink-0"
                >
                  {doctor.name?.charAt(0)}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-base font-bold text-ink truncate">{doctor.name}</h3>
                  <MdVerified className="w-4 h-4 text-brand shrink-0" aria-label="Verified doctor" />
                </div>
                <p className="text-sm text-muted mt-0.5">{doctor.specialty || "General"}</p>
              </div>
            </div>
          </section>

          <section className="app-surface p-5 sm:p-6 space-y-4">
            <h2 className="app-section-title flex items-center gap-2">
              <HiOutlineUser className="w-5 h-5 text-brand shrink-0" aria-hidden="true" />
              Patient information
            </h2>
            <div className="flex items-center gap-4">
              <div
                aria-hidden="true"
                className="w-16 h-16 rounded-full bg-slate-100 border border-line text-navy flex items-center justify-center text-xl font-bold shrink-0"
              >
                {patient.fullName?.charAt(0)}
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-ink truncate">{patient.fullName}</h3>
                <p className="text-xs font-mono text-muted mt-1">
                  Patient ID: {patient.patientCode}
                </p>
              </div>
            </div>
          </section>
        </div>

        {cancelError && (
          <p role="alert" className="app-notice app-notice-danger font-medium">
            {cancelError}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-2 flex-wrap">
          <DoctorAppointmentActions appointment={appointment} role={role} />
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="app-action app-action-secondary"
          >
            Back to appointments
          </button>
          {showCancel && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={cancel.isPending}
              className="app-action app-action-danger"
            >
              {cancel.isPending ? "Cancelling…" : "Cancel appointment"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default AppointmentDetails;
