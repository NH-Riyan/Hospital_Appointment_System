import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { dhakaToday } from "../../utils/dhakaDate";

const VALID_ACTIONS = new Set([
  "check-in",
  "undo-check-in",
  "start",
  "return",
  "skip",
]);

export function useAssistedDoctors() {
  const axiosSecure = useAxiosSecure();
  return useQuery({
    queryKey: ["assistantDoctors"],
    queryFn: async () => (await axiosSecure.get("/assistant/doctors")).data,
  });
}

export function useAssistantDay(doctorId, date) {
  const axiosSecure = useAxiosSecure();
  const isToday = !date || date === dhakaToday();

  return useQuery({
    queryKey: ["assistantDay", doctorId, date || "today"],
    enabled: Boolean(doctorId),
    refetchInterval: isToday ? 20_000 : false,
    retry: (count, error) => {
      const status = error?.response?.status;
      return count < 2 && status !== 404 && status !== 403;
    },
    queryFn: async () => {
      const params = date ? { date } : undefined;
      return (
        await axiosSecure.get(`/assistant/doctors/${doctorId}/day`, { params })
      ).data;
    },
  });
}

export function useAssistantAction() {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, action }) => {
      if (!VALID_ACTIONS.has(action)) {
        throw new Error(`Invalid assistant action: ${action}`);
      }
      return (await axiosSecure.post(`/assistant/appointments/${id}/${action}`))
        .data;
    },
    // Returned, so the row stays "pending" until the refreshed list arrives.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["assistantDay"] }),
  });
}

export function useDoctorAssistants() {
  const axiosSecure = useAxiosSecure();
  return useQuery({
    queryKey: ["doctorAssistants"],
    queryFn: async () => (await axiosSecure.get("/doctor/me/assistants")).data,
  });
}

export function useAddAssistant() {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ email, name, phone }) =>
      (await axiosSecure.post("/doctor/me/assistants", { email, name, phone }))
        .data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctorAssistants"] });
    },
  });
}

export function useRemoveAssistant() {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id) => {
      await axiosSecure.delete(`/doctor/me/assistants/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctorAssistants"] });
    },
  });
}
