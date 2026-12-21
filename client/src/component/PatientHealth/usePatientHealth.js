import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";

/** The patient's health notes for the doctor of this visit (doctor only). */
const usePatientHealth = (appointmentId, enabled = true) => {
  const axiosSecure = useAxiosSecure();
  return useQuery({
    queryKey: ["patientHealth", appointmentId],
    queryFn: async () => (await axiosSecure.get(`/doctor/appointments/${appointmentId}/patient-health`)).data,
    enabled: Boolean(enabled && appointmentId),
    staleTime: 60_000,
  });
};

export default usePatientHealth;
