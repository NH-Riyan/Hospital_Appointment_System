import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";
import { formatSerial } from "../../utils/serial";

const canCompleteAppointment = (apt) =>
  Boolean(apt && ["booked", "checked_in", "in_progress", "no_show"].includes(apt.status));

const DoctorAppointmentActions = ({ appointment, role, doctorStatus }) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState("");
  const today = dhakaToday();

  const complete = useMutation({
    mutationFn: async () =>
      (await axiosSecure.post(`/doctor/appointments/${appointment.id}/complete`)).data,
    onMutate: () => setActionError(""),
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ["appointment", appointment.id] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
      queryClient.invalidateQueries({ queryKey: ["doctorHistory"] });
      await Swal.fire({
        title: "Completed",
        text: "Appointment marked as completed.",
        icon: "success",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["appointment", appointment.id] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
      queryClient.invalidateQueries({ queryKey: ["doctorHistory"] });
      const msg = apiErrorMessage(err, "Failed to complete the appointment.");
      setActionError(msg);
      Swal.fire({
        title: "Could not complete",
        text: msg,
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
  });

  const start = useMutation({
    mutationFn: async () =>
      (await axiosSecure.post(`/doctor/appointments/${appointment.id}/start`)).data,
    onMutate: () => setActionError(""),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointment", appointment.id] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay", appointment.date] });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["appointment", appointment.id] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay", appointment.date] });
      const code = err?.response?.data?.error?.code;
      const msg = apiErrorMessage(err, "Could not call this patient in.");
      setActionError(msg);
      Swal.fire({
        title: code === "visit_in_progress" ? "Finish current visit first" : "Could not call in",
        text: msg,
        icon: code === "visit_in_progress" ? "info" : "error",
        confirmButtonColor: "#147d78",
      });
    },
  });

  const returnToQueue = useMutation({
    mutationFn: async () =>
      (await axiosSecure.post(`/doctor/appointments/${appointment.id}/return`)).data,
    onMutate: () => setActionError(""),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointment", appointment.id] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay", appointment.date] });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["appointment", appointment.id] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay", appointment.date] });
      const msg = apiErrorMessage(err, "Could not return this patient to the queue.");
      setActionError(msg);
      Swal.fire({
        title: "Could not return to queue",
        text: msg,
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
  });

  if (role !== "doctor" || doctorStatus === "suspended" || !canCompleteAppointment(appointment)) {
    return null;
  }

  const isFuture = appointment.date > today;
  const isToday = appointment.date === today;
  const isInProgress = appointment.status === "in_progress";
  const showCallIn = isToday && !isInProgress;
  const showReturnToQueue = isToday && isInProgress;
  const isBusy = complete.isPending || start.isPending || returnToQueue.isPending;

  const handleComplete = async () => {
    const result = await Swal.fire({
      title: "Mark as completed?",
      text: `Mark ${appointment.patient?.fullName || "this patient"}'s appointment (Serial ${formatSerial(appointment.serialNo)}) as completed?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Yes, mark completed",
      cancelButtonText: "Cancel",
    });
    if (result.isConfirmed) {
      complete.mutate();
    }
  };

  if (isFuture) {
    return (
      <div data-slot="doctor-actions" className="w-full sm:w-auto">
        <p className="app-notice text-sm">
          Scheduled for a future date — completion becomes available on the visit date.
        </p>
      </div>
    );
  }

  return (
    <div data-slot="doctor-actions" className="space-y-3 w-full sm:w-auto">
      {actionError && (
        <p role="alert" className="app-notice app-notice-danger font-medium">
          {actionError}
        </p>
      )}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
        {showCallIn && (
          <button
            type="button"
            onClick={() => start.mutate()}
            disabled={isBusy}
            className="app-action w-full sm:w-auto"
          >
            {start.isPending ? "Calling…" : "Call in"}
          </button>
        )}
        <button
          type="button"
          onClick={handleComplete}
          disabled={isBusy}
          className={
            showCallIn
              ? "app-action app-action-secondary w-full sm:w-auto"
              : "app-action w-full sm:w-auto"
          }
        >
          {complete.isPending ? "Completing…" : "Mark completed"}
        </button>
        {showReturnToQueue && (
          <button
            type="button"
            onClick={() => returnToQueue.mutate()}
            disabled={isBusy}
            className="app-action app-action-secondary w-full sm:w-auto"
          >
            {returnToQueue.isPending ? "Returning…" : "Back to queue"}
          </button>
        )}
      </div>
    </div>
  );
};

export default DoctorAppointmentActions;
