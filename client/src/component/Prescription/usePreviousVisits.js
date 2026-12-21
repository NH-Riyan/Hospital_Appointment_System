import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";

/** The patient's earlier completed visits with this doctor (doctor only), newest first. */
const usePreviousVisits = (appointmentId, enabled) => {
  const axiosSecure = useAxiosSecure();
  return useQuery({
    queryKey: ["previousVisits", appointmentId],
    queryFn: async () => (await axiosSecure.get(`/doctor/appointments/${appointmentId}/previous-visits`)).data.items,
    enabled: Boolean(enabled && appointmentId),
    staleTime: 60_000,
  });
};

export default usePreviousVisits;
