import { useState } from "react";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import useT from "../../i18n/useT";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import {
  HiOutlineArrowLeft,
  HiOutlineClock,
  HiOutlineDocumentText,
  HiOutlineUser,
} from "react-icons/hi2";
import { MdVerified } from "react-icons/md";
import { RiStethoscopeLine } from "react-icons/ri";
import { ErrorState, StatusBadge } from "../../component/UI";
import { AppointmentDetailsSkeleton } from "../../component/Appointment/AppointmentSkeletons";
import DoctorAvatar from "../../component/Appointment/DoctorAvatar";
import StatusTimeline from "../../component/Appointment/StatusTimeline";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import DoctorAppointmentActions from "../../component/Doctor/DoctorAppointmentActions";
import PrescriptionSection from "../../component/Prescription/PrescriptionSection";
import VisitReviewSection from "../../component/Rating/VisitReviewSection";
import PatientHealthCard from "../../component/PatientHealth/PatientHealthCard";
import HealthInfoNudge from "../../component/PatientHealth/HealthInfoNudge";
import PreviousVisits from "../../component/Prescription/PreviousVisits";
import { apiErrorMessage, dhakaToday, formatTaka } from "../../utils/dhakaDate";
import {
  STATUS_LABEL,
  STATUS_TONE,
  displayStatus,
  canCancelAppointment,
  isActiveToday,
} from "../../utils/appointments";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";
import { categoryLabel, formatSize } from "../../utils/records";
import { formatRange12, formatTime12 } from "../../utils/time12";
import { relativeDay } from "../../utils/relativeDay";
import {
  STATUS_GUIDANCE,
  formatLongDate,
  visitTypeLabel,
} from "../../utils/appointmentDisplay";
import { formatSerial } from "../../utils/serial";

const translateRelativeDay = (rel, t) => {
  if (!rel) return "";
  let m = rel.match(/^In (\d+) days$/);
  if (m) return t("In {n} days", { n: m[1] });
  m = rel.match(/^(\d+) days ago$/);
  if (m) return t("{n} days ago", { n: m[1] });
  m = rel.match(/^(\d+) weeks ago$/);
  if (m) return t("{n} weeks ago", { n: m[1] });
  return t(rel);
};

const AppointmentDetails = () => {
  const { t } = useT();
  const { me } = useMe();
  const role = me?.role;
  const backTo = "/appointments";
  const backLabel = role === "doctor" ? "Appointments" : "My appointments";
  const { id } = useParams();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [cancelError, setCancelError] = useState("");

  const { data: appointment, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["appointment", id],
    queryFn: async () => (await axiosSecure.get(`/appointments/${id}`)).data,
    refetchInterval: (query) => (isActiveToday(query.state.data) ? 60_000 : false),
  });

  const cancel = useMutation({
    mutationFn: async () => (await axiosSecure.post(`/appointments/${id}/cancel`)).data,
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ["patientAppointments"] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      queryClient.invalidateQueries({ queryKey: ["records"] });
      queryClient.invalidateQueries({ queryKey: ["doctor"] });
      await Swal.fire({
        title: t("Cancelled"),
        text: t("Your appointment has been cancelled."),
        icon: "success",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => {
      setCancelError(apiErrorMessage(err, t("Failed to cancel the appointment.")));
      // 409 cannot_cancel means our view was stale: refresh it.
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
    },
  });

  const handleCancel = async () => {
    setCancelError("");
    const result = await Swal.fire({
      title: t("Cancel appointment?"),
      text: t("Are you sure you want to cancel this appointment? Your serial number will not be reused."),
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: t("Yes, cancel it"),
      cancelButtonText: t("No, keep it"),
    });
    if (result.isConfirmed) cancel.mutate();
  };

  if (isLoading) return <AppointmentDetailsSkeleton />;

  if (isError || !appointment) {
    const notFound = error?.response?.status === 404 || error?.response?.status === 403;
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content space-y-4">
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-strong hover:text-brand"
          >
            <HiOutlineArrowLeft className="w-4 h-4" aria-hidden="true" />
            {t(backLabel)}
          </Link>
          <ErrorState
            title={notFound ? t("Appointment not found") : t("Failed to load appointment details")}
            description={apiErrorMessage(error, t("Check your connection and try again."))}
            onRetry={notFound ? undefined : refetch}
          />
        </div>
      </div>
    );
  }

  const {
    date,
    status,
    notes,
    fee,
    estimatedTime,
    session,
    queue,
    serialNo,
    type,
    doctor,
    patient,
    records,
  } = appointment;

  const isPatient = role === "patient";
  const isDoctor = role === "doctor";
  const showCancel = isPatient && canCancelAppointment(appointment);

  const doctorName = doctorDisplayName(doctor?.name);
  const relLabel = translateRelativeDay(relativeDay(date), t);
  const isToday = date === dhakaToday();
  const longDate = formatLongDate(date);
  const estTime12 = estimatedTime ? formatTime12(estimatedTime) : "";
  const sessionRange12 = session ? formatRange12(session.startTime, session.endTime) : "";
  const shownStatus = displayStatus(appointment);
  const isSkipped = shownStatus === "skipped";
  const guidance = isSkipped ? "" : STATUS_GUIDANCE[status] || "";

  if (isDoctor) {
    const patientName = patient?.fullName || "Patient";
    const patientInitials = getInitials(patientName, "P");
    const patientMeta = [
      patient?.patientCode || null,
      patient?.age != null ? `${patient.age} yrs` : null,
      patient?.gender || null,
    ].filter(Boolean);
    const isSuspended = me?.doctorStatus === "suspended";

    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content space-y-6">
          <div>
            <Link
              to="/appointments"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-strong hover:text-brand min-h-[44px] py-2"
            >
              <HiOutlineArrowLeft className="w-4 h-4" aria-hidden="true" />
              Daily queue
            </Link>
          </div>

          {isSuspended && (
            <div role="status" className="app-notice app-notice-danger">
              <p className="font-semibold">Account suspended</p>
              <p className="text-sm mt-0.5">
                Your profile is suspended. Booking and completion actions are disabled.
              </p>
            </div>
          )}

          {/* 1. Patient first */}
          <section className="app-surface p-5 sm:p-6 space-y-5" aria-labelledby="doctor-patient-heading">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div
                  aria-hidden="true"
                  className="w-14 h-14 rounded-[12px] bg-brand-soft border border-[rgb(20_125_120/0.2)] text-brand-strong flex items-center justify-center font-display text-lg font-bold shrink-0 select-none"
                >
                  {patientInitials}
                </div>
                <div className="min-w-0">
                  <h1
                    id="doctor-patient-heading"
                    className="app-heading truncate"
                  >
                    {patientName}
                  </h1>
                  {patientMeta.length > 0 && (
                    <p className="text-sm text-muted tabular-nums mt-1">
                      {patientMeta.join(" · ")}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {relLabel && (
                  <span className="inline-flex items-center min-h-[28px] px-2.5 py-1 rounded-[8px] bg-brand-soft text-brand-strong text-[13px] font-semibold">
                    {relLabel}
                  </span>
                )}
                <StatusBadge tone={STATUS_TONE[shownStatus]}>
                  {STATUS_LABEL[shownStatus] || status}
                </StatusBadge>
              </div>
            </div>

            {/* 2. Ticket (serial, date, time) */}
            <div className="app-panel-soft p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 items-center">
              <div>
                <p className="text-xs font-medium text-muted">Serial</p>
                <p
                  className={`font-display text-3xl font-bold tabular-nums leading-tight mt-0.5 ${
                    status === "cancelled" ? "text-muted line-through" : "text-brand-strong"
                  }`}
                >
                  {formatSerial(serialNo)}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium text-muted">Date</p>
                <p className="text-sm font-semibold text-ink mt-1">{longDate}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-muted">Time</p>
                <p className="text-sm font-semibold text-ink tabular-nums mt-1">
                  {estTime12 ? `~${estTime12}` : "Queue-based"}
                </p>
                {sessionRange12 && (
                  <p className="text-xs text-muted tabular-nums mt-0.5">
                    Session {sessionRange12}
                  </p>
                )}
              </div>

              <div>
                <p className="text-xs font-medium text-muted">Visit type &amp; fee</p>
                <p className="text-sm font-semibold text-ink mt-1">
                  {visitTypeLabel(type)}
                </p>
                <p className="text-xs font-semibold text-muted tabular-nums mt-0.5">
                  {formatTaka(fee)}
                </p>
              </div>
            </div>
          </section>

          <PatientHealthCard appointment={appointment} />

          <PrescriptionSection appointment={appointment} role={role} />

          <PreviousVisits appointment={appointment} />

          {/* 3. Notes + 4. Attached records */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-6">
              {/* Two empty cards say one thing, so an empty visit gets one line. */}
              {!notes && records.length === 0 ? (
              <section className="app-surface p-5 sm:p-6 space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="app-icon-chip" aria-hidden="true">
                    <HiOutlineUser className="w-[18px] h-[18px]" />
                  </span>
                  <h2 className="app-section-title">From the patient</h2>
                </div>
                <p className="text-sm text-muted">No notes or records were added to this appointment.</p>
              </section>
              ) : (
              <>
              <section className="app-surface p-5 sm:p-6 space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="app-icon-chip" aria-hidden="true">
                    <HiOutlineUser className="w-[18px] h-[18px]" />
                  </span>
                  <h2 className="app-section-title">Patient notes</h2>
                </div>
                {notes ? (
                  <p className="rounded-[10px] border border-line bg-canvas/60 px-4 py-3 text-sm text-ink leading-relaxed whitespace-pre-wrap">
                    {notes}
                  </p>
                ) : (
                  <p className="text-sm text-muted">No notes added by the patient.</p>
                )}
              </section>

              <section className="app-surface p-5 sm:p-6 space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="app-icon-chip" aria-hidden="true">
                    <HiOutlineDocumentText className="w-[18px] h-[18px]" />
                  </span>
                  <h2 className="app-section-title">Attached records</h2>
                </div>

                {records.length === 0 ? (
                  <p className="text-sm text-muted">No records were attached to this appointment.</p>
                ) : (
                  <ul className="divide-y divide-line border border-line rounded-[12px]">
                    {records.map((r) => (
                      <li
                        key={r.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="text-[15px] font-semibold text-ink break-words">{r.title}</p>
                          <p className="text-[13px] text-muted mt-0.5 tabular-nums">
                            {[
                              categoryLabel(r.category),
                              r.testDate || null,
                              r.facility || null,
                              r.sizeBytes ? formatSize(r.sizeBytes) : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                        <OpenRecordButton
                          recordId={r.id}
                          className="app-action app-action-secondary app-action-sm w-full sm:w-auto shrink-0"
                        >
                          Open
                        </OpenRecordButton>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              </>
              )}
            </div>

            <section className="lg:col-span-5 app-surface p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <span className="app-icon-chip" aria-hidden="true">
                  <HiOutlineClock className="w-[18px] h-[18px]" />
                </span>
                <h2 className="app-section-title">Status timeline</h2>
              </div>
              <StatusTimeline appointment={appointment} />
            </section>
          </div>

          {/* 5. Doctor actions */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 pt-1">
            <DoctorAppointmentActions
              appointment={appointment}
              role={role}
              doctorStatus={me?.doctorStatus}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <div>
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-strong hover:text-brand min-h-[44px] py-2"
          >
            <HiOutlineArrowLeft className="w-4 h-4" aria-hidden="true" />
            {t(backLabel)}
          </Link>
        </div>

        {/* 1. Ticket hero */}
        <section className="app-surface p-5 sm:p-6 space-y-5" aria-label={t("Appointment ticket")}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="block text-sm font-medium text-muted">{t("Serial number")}</span>
              <h1 className="font-display text-5xl sm:text-6xl font-bold text-ink tabular-nums leading-none mt-1.5">
                {formatSerial(serialNo)}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {relLabel && (
                <span className="inline-flex items-center min-h-[28px] px-2.5 py-1 rounded-[8px] bg-brand-soft text-brand-strong text-[13px] font-semibold">
                  {relLabel}
                </span>
              )}
              <StatusBadge tone={STATUS_TONE[shownStatus]}>
                {t(STATUS_LABEL[shownStatus] || status)}
              </StatusBadge>
            </div>
          </div>

          <div className="app-panel-soft p-4 sm:p-5 space-y-2">
            <p className="text-base sm:text-lg font-semibold text-ink">{longDate}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink">
              <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                <HiOutlineClock className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                {estTime12 ? t("Est. ~{time}", { time: estTime12 }) : t("Queue-based")}
              </span>
              {sessionRange12 && (
                <span className="text-muted tabular-nums">{t("Session {range}", { range: sessionRange12 })}</span>
              )}
            </div>
            {status === "in_progress" ? (
              <div className="space-y-1.5 pt-1">
                <p className="app-notice app-notice-success font-semibold text-sm">
                  {isPatient ? t("You're with the doctor now") : t("With the doctor now")}
                </p>
                {queue && (
                  <p className="text-xs text-muted tabular-nums">
                    {queue.seen > 0
                      ? t("{seen} seen so far · {total} booked for this session", {
                          seen: queue.seen,
                          total: queue.totalBooked,
                        })
                      : t("{total} booked for this session", { total: queue.totalBooked })}
                  </p>
                )}
              </div>
            ) : isSkipped ? (
              <p
                role="status"
                className={
                  isPatient ? "app-notice app-notice-warning mt-1" : "app-notice mt-1"
                }
              >
                {isPatient
                  ? t("Your turn passed while you were away. Tell the chamber when you arrive and the doctor can still see you.")
                  : t("Skipped: the patient was not there when called.")}
              </p>
            ) : queue ? (
              <div className="space-y-1 pt-0.5">
                {isToday && (status === "booked" || status === "checked_in") && (
                  <p className="text-sm font-semibold text-brand-strong tabular-nums">
                    {queue.nowServing != null
                      ? queue.ahead === 0
                        ? t("Now serving {n} · You're next", { n: formatSerial(queue.nowServing) })
                        : t("Now serving {n} · {ahead} ahead of you", {
                            n: formatSerial(queue.nowServing),
                            ahead: queue.ahead,
                          })
                      : queue.ahead === 0
                        ? t("First in line")
                        : t("{ahead} ahead of you", { ahead: queue.ahead })}
                  </p>
                )}
                <p
                  className={`${
                    isToday && (status === "booked" || status === "checked_in")
                      ? "text-xs text-muted"
                      : "text-sm font-semibold text-brand-strong"
                  } tabular-nums`}
                >
                  {[
                    queue.ahead === 0
                      ? t("First in line")
                      : t("{ahead} ahead of you", { ahead: queue.ahead }),
                    t("{total} booked for this session", { total: queue.totalBooked }),
                    queue.seen > 0 ? t("{seen} seen so far", { seen: queue.seen }) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            ) : null}
          </div>

          {guidance && (
            <p className="text-sm text-muted leading-relaxed">{t(guidance)}</p>
          )}
          {status === "cancelled" && appointment.cancelReason && (
            <p className="text-sm text-muted leading-relaxed break-words">
              {t("Cancelled by the doctor: {reason}", { reason: appointment.cancelReason })}
            </p>
          )}
        </section>

        <PrescriptionSection appointment={appointment} role={role} />

        {isPatient && <VisitReviewSection key={appointment.id} appointment={appointment} />}

        {isPatient && <HealthInfoNudge appointment={appointment} />}

        {/* 2. Status timeline + 3. Doctor */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 app-surface p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <span className="app-icon-chip" aria-hidden="true">
                <HiOutlineClock className="w-[18px] h-[18px]" />
              </span>
              <h2 className="app-section-title">{t("Status timeline")}</h2>
            </div>
            <StatusTimeline appointment={appointment} />
          </section>

          <section className="lg:col-span-7 app-surface p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="app-icon-chip" aria-hidden="true">
                  <RiStethoscopeLine className="w-[18px] h-[18px]" />
                </span>
                <h2 className="app-section-title">{t("Doctor")}</h2>
              </div>

              <div className="flex items-start gap-4">
                <DoctorAvatar doctor={doctor} size="lg" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-base font-semibold text-ink truncate">{doctorName}</h3>
                    <MdVerified className="w-4 h-4 text-brand shrink-0" aria-label={t("Verified doctor")} />
                  </div>
                  <p className="text-sm font-medium text-brand">
                    {doctor?.specialty || t("General")}
                  </p>
                  {doctor?.degrees && (
                    <p className="text-sm text-muted">{doctor.degrees}</p>
                  )}
                </div>
              </div>
            </div>

            {doctor?.id && (
              <div className="pt-4 border-t border-line">
                <Link
                  to={`/doctor/${doctor.id}`}
                  className="app-action app-action-secondary app-action-sm w-full sm:w-auto"
                >
                  {t("View doctor profile")}
                </Link>
              </div>
            )}
          </section>
        </div>

        {/* 4. Visit details + Records and notes */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 app-surface p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="app-icon-chip" aria-hidden="true">
                <HiOutlineUser className="w-[18px] h-[18px]" />
              </span>
              <h2 className="app-section-title">{t("Visit details")}</h2>
            </div>

            <dl className="divide-y divide-line">
              <div className="py-3 first:pt-0 flex items-baseline justify-between gap-4">
                <dt className="text-sm text-muted">{t("Type")}</dt>
                <dd className="text-sm font-semibold text-ink text-right">
                  {t(visitTypeLabel(type))}
                </dd>
              </div>
              <div className="py-3 flex items-baseline justify-between gap-4">
                <dt className="text-sm text-muted">{t("Fee")}</dt>
                <dd className="font-display text-lg font-bold text-ink tabular-nums text-right">
                  {formatTaka(fee)}
                </dd>
              </div>
              <div className="py-3 flex items-baseline justify-between gap-4">
                <dt className="text-sm text-muted">{t("Patient")}</dt>
                <dd className="text-sm font-semibold text-ink text-right">
                  {patient?.fullName}
                </dd>
              </div>
              <div className="py-3 last:pb-0 flex items-baseline justify-between gap-4">
                <dt className="text-sm text-muted">{t("Patient ID")}</dt>
                <dd className="text-sm tabular-nums text-muted text-right">
                  {patient?.patientCode}
                </dd>
              </div>
            </dl>
          </section>

          <section className="lg:col-span-7 app-surface p-5 sm:p-6 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="app-icon-chip" aria-hidden="true">
                  <HiOutlineDocumentText className="w-[18px] h-[18px]" />
                </span>
                <h2 className="app-section-title">{t("Records and notes")}</h2>
              </div>

              <div className="pt-1">
                <h3 className="text-sm font-medium text-muted mb-1.5">{t("Notes")}</h3>
                {notes ? (
                  <p className="rounded-[10px] border border-line bg-canvas/60 px-4 py-3 text-sm text-ink leading-relaxed whitespace-pre-wrap">
                    {notes}
                  </p>
                ) : (
                  <p className="text-sm text-muted">{t("No notes added")}</p>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-line space-y-3">
              <h3 className="text-sm font-medium text-muted">{t("Attached records")}</h3>
              {records.length === 0 ? (
                <p className="text-sm text-muted">{t("No records were attached to this appointment.")}</p>
              ) : (
                <ul className="divide-y divide-line border border-line rounded-[12px]">
                  {records.map((r) => (
                    <li
                      key={r.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-ink break-words">{r.title}</p>
                        <p className="text-[13px] text-muted mt-0.5 tabular-nums">
                          {[
                            t(categoryLabel(r.category)),
                            r.testDate || null,
                            r.facility || null,
                            r.sizeBytes ? formatSize(r.sizeBytes) : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <OpenRecordButton
                        recordId={r.id}
                        className="app-action app-action-secondary app-action-sm w-full sm:w-auto shrink-0"
                      >
                        {t("View")}
                      </OpenRecordButton>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>

        {cancelError && (
          <p role="alert" className="app-notice app-notice-danger font-medium">
            {cancelError}
          </p>
        )}

        {/* 5. Actions */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 pt-1">
          <DoctorAppointmentActions appointment={appointment} role={role} />


          {showCancel && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={cancel.isPending}
              className="app-action app-action-danger w-full sm:w-auto sm:ml-auto"
            >
              {cancel.isPending ? t("Cancelling…") : t("Cancel appointment")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default AppointmentDetails;
