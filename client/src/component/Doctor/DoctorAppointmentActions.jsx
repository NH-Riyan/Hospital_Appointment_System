/* eslint-disable react/prop-types */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";

const canCompleteAppointment = (apt) =>
  Boolean(apt && apt.status !== "completed" && apt.status !== "cancelled");

const DoctorAppointmentActions = ({ appointment, role }) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  const complete = useMutation({
    mutationFn: async () =>
      (await axiosSecure.post(`/doctor/appointments/${appointment.id}/complete`)).data,
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ["appointment", appointment.id] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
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
      Swal.fire({
        title: "Could not complete",
        text: apiErrorMessage(err, "Failed to complete the appointment."),
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
  });

  if (role !== "doctor" || !canCompleteAppointment(appointment)) {
    return null;
  }

  const handleComplete = async () => {
    const result = await Swal.fire({
      title: "Mark as completed?",
      text: `Mark ${appointment.patient?.fullName || "this patient"}'s appointment (Serial #${appointment.serialNo}) as completed?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Yes, mark completed",
      cancelButtonText: "Cancel",
    });
    if (result.isConfirmed) {
      complete.mutate();
    }
  };

  return (
    <div data-slot="doctor-actions">
      <button
        type="button"
        onClick={handleComplete}
        disabled={complete.isPending}
        className="px-8 py-5 bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-sm font-semibold rounded-xl hover:from-teal-700 hover:to-emerald-700 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {complete.isPending ? "Completing…" : "Mark completed"}
      </button>
    </div>
  );
};

export default DoctorAppointmentActions;
