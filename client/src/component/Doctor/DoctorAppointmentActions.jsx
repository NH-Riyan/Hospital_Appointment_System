import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";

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

  if (role !== "doctor" || doctorStatus === "suspended" || !canCompleteAppointment(appointment)) {
    return null;
  }

  const isFuture = appointment.date > today;

  const handleComplete = async () => {
    const result = await Swal.fire({
      title: "Mark as completed?",
      text: `Mark ${appointment.patient?.fullName || "this patient"}'s appointment (Serial #${appointment.serialNo}) as completed?`,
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
      <button
        type="button"
        onClick={handleComplete}
        disabled={complete.isPending}
        className="app-action w-full sm:w-auto"
      >
        {complete.isPending ? "Completing…" : "Mark completed"}
      </button>
    </div>
  );
};

export default DoctorAppointmentActions;
