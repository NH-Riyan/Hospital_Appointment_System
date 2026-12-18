import { useState } from "react";
import { useParams, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import { HiOutlineCalendar, HiOutlineUser, HiOutlineDocumentText } from "react-icons/hi2";
import { MdVerified } from "react-icons/md";
import { RiStethoscopeLine } from "react-icons/ri";
import { ErrorState, LoadingState, StatusBadge } from "../../component/UI";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import DoctorAppointmentActions from "../../component/Doctor/DoctorAppointmentActions";
import { apiErrorMessage, formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE, canCancelAppointment } from "../../utils/appointments";
import { categoryLabel } from "../../utils/records";

const AppointmentDetails = () => {
  const { me } = useMe();
  const role = me?.role;
  const pageBg =
    role === "doctor"
      ? "bg-gradient-to-b from-cyan-700 via-white to-cyan-700"
      : "bg-gradient-to-br from-teal-600 via-white to-teal-600";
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
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6">
        <ErrorState
          title={notFound ? "Appointment not found" : "Failed to load appointment details"}
          description={apiErrorMessage(error, "Check your connection and try again.")}
          onRetry={notFound ? undefined : refetch}
        />
        <button onClick={() => navigate(-1)} className="app-action app-action-secondary">Go Back</button>
      </div>
    );
  }

  const { date, status, notes, fee, estimatedTime, serialNo, type, doctor, patient, records, createdAt } = appointment;
  const showCancel = role === "patient" && canCancelAppointment(appointment);

  return (
    <div className={`min-h-screen ${pageBg}`}>
      <div className="max-w-6xl mx-auto p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div className="text-black">
            <p className="text-md font-semibold tracking-widest uppercase mb-1">Appointment Details</p>
            <h1 className="text-2xl font-bold">Booking Overview</h1>
            <p className="text-slate-500 text-sm mt-0.5">View full information about this booking</p>
          </div>
          <StatusBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status] || status}</StatusBadge>
        </div>

        <div className="bg-white/50 backdrop-blur-xl rounded-2xl border border-blue-100 shadow-sm overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-teal-400 to-emerald-400" />
          <div className="p-8">
            <h2 className="text-base font-semibold text-slate-800 mb-6 flex items-center gap-2">
              <HiOutlineCalendar className="text-blue-500 text-lg" />
              Appointment Summary
            </h2>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-gradient-to-br from-blue-500 to-blue-700 rounded-xl p-4 shadow-sm">
                <p className="text-[10px] font-semibold text-blue-200 uppercase tracking-widest mb-1">Date</p>
                <p className="text-sm font-semibold text-white leading-tight">{formatDateLabel(date)}</p>
              </div>
              <div className="bg-gradient-to-br from-teal-400 to-teal-600 rounded-xl p-4 shadow-sm">
                <p className="text-[10px] font-semibold text-teal-100 uppercase tracking-widest mb-1">Est. time</p>
                <p className="text-sm font-semibold text-white">{estimatedTime || "To be announced"}</p>
              </div>
              <div className="bg-gradient-to-br from-emerald-400 to-emerald-600 rounded-xl p-4 shadow-sm">
                <p className="text-[10px] font-semibold text-emerald-100 uppercase tracking-widest mb-1">Fee</p>
                <p className="text-sm font-semibold text-white">{formatTaka(fee)}</p>
              </div>
              <div className="bg-gradient-to-br from-violet-500 to-purple-600 rounded-xl p-4 shadow-sm">
                <p className="text-[10px] font-semibold text-violet-200 uppercase tracking-widest mb-1">Type</p>
                <p className="text-sm font-semibold text-white capitalize">{type === "report_review" ? "Report review" : "Consultation"}</p>
              </div>
              <div className="bg-gradient-to-br from-slate-500 to-slate-700 rounded-xl p-4 shadow-sm">
                <p className="text-[10px] font-semibold text-slate-300 uppercase tracking-widest mb-1">Booked At</p>
                <p className="text-xs font-semibold text-white leading-tight">{new Date(createdAt).toLocaleString()}</p>
              </div>
            </div>

            {notes && (
              <div className="mt-8 pt-6 border-t border-slate-100">
                <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                  <HiOutlineDocumentText className="text-amber-500" />
                  Patient Notes
                </h3>
                <div className="bg-amber-50 border border-amber-100 rounded-xl p-5 relative">
                  <div className="absolute top-0 left-0 w-1 h-full bg-amber-400 rounded-l-xl"></div>
                  <p className="text-amber-900 text-sm leading-relaxed italic whitespace-pre-wrap">{notes}</p>
                </div>
              </div>
            )}

            <div className="mt-8 pt-6 border-t border-slate-100">
              <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                <HiOutlineDocumentText className="text-blue-500" />
                Attached Records
              </h3>
              {records.length === 0 ? (
                <p className="text-sm text-slate-500">No records were attached to this appointment.</p>
              ) : (
                <ul className="grid gap-2">
                  {records.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800 break-words">{r.title}</p>
                        <p className="text-xs text-slate-500">
                          {categoryLabel(r.category)}
                          {r.testDate ? ` · ${r.testDate}` : ""}
                        </p>
                      </div>
                      <OpenRecordButton recordId={r.id} className="px-4 py-2 text-xs font-semibold rounded-lg bg-white border border-blue-200 text-blue-700 hover:bg-blue-600 hover:text-white transition-colors">
                        View
                      </OpenRecordButton>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-8 pt-6 border-t border-slate-100 flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-3 bg-gradient-to-r from-blue-600 to-blue-800 text-white px-6 py-3 rounded-xl shadow-sm">
                <div>
                  <p className="text-[10px] font-semibold text-blue-200 uppercase tracking-widest">Queue position</p>
                  <p className="text-base font-bold">Serial : {serialNo}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white/50 backdrop-blur-xl rounded-2xl border border-teal-100 shadow-sm overflow-hidden">
            <div className="h-1.5 w-full bg-gradient-to-r from-teal-400 to-emerald-500" />
            <div className="p-8">
              <h2 className="text-base font-semibold text-slate-800 mb-6 flex items-center gap-2">
                <RiStethoscopeLine className="text-teal-500 text-lg" />
                Doctor Information
              </h2>
              <div className="flex items-center gap-5">
                {doctor.photoUrl ? (
                  <img src={doctor.photoUrl} alt={doctor.name} className="w-20 h-20 rounded-2xl object-cover border-2 border-teal-100" />
                ) : (
                  <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-teal-400 to-emerald-500 flex items-center justify-center text-white text-2xl font-bold shadow-sm">
                    {doctor.name?.charAt(0)}
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-lg font-bold text-slate-900">{doctor.name}</h3>
                    <MdVerified className="text-blue-500 text-base" />
                  </div>
                  <span className="inline-block mt-1 text-xs font-medium bg-teal-50 text-teal-700 border border-teal-100 px-3 py-1 rounded-full">
                    {doctor.specialty || "General"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white/50 backdrop-blur-xl rounded-2xl border border-violet-100 shadow-sm overflow-hidden">
            <div className="h-1.5 w-full bg-gradient-to-r from-violet-500 to-purple-600" />
            <div className="p-8">
              <h2 className="text-base font-semibold text-slate-800 mb-6 flex items-center gap-2">
                <HiOutlineUser className="text-violet-500 text-lg" />
                Patient Information
              </h2>
              <div className="flex items-center gap-5">
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white text-2xl font-bold shadow-sm">
                  {patient.fullName?.charAt(0)}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">{patient.fullName}</h3>
                  <span className="inline-block mt-1 text-xs font-medium bg-violet-50 text-violet-700 border border-violet-100 px-3 py-1 rounded-full">
                    Patient ID: {patient.patientCode}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {cancelError && (
          <p role="alert" className="text-center text-sm font-semibold text-red-700">{cancelError}</p>
        )}

        <div className="flex justify-center gap-3 pt-2 pb-6 flex-wrap">
          <DoctorAppointmentActions appointment={appointment} role={role} />
          <button
            onClick={() => navigate(-1)}
            className="px-20 py-5 bg-gradient-to-r from-blue-600 to-blue-800 text-white text-sm font-semibold rounded-xl hover:from-blue-700 hover:to-blue-900 transition-all shadow-sm"
          >
            Back to Appointments
          </button>
          {showCancel && (
            <button
              onClick={handleCancel}
              disabled={cancel.isPending}
              className="px-9 py-2.5 bg-white border border-red-200 text-red-600 text-sm font-semibold rounded-xl hover:bg-red-600 hover:text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {cancel.isPending ? "Cancelling…" : "Cancel Appointment"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default AppointmentDetails;
