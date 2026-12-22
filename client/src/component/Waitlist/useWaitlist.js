import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";

export const WAITLIST_QUERY_KEY = ["waitlist"];

export function minutesLeft(offerExpiresAt, now = Date.now()) {
  if (!offerExpiresAt) return 0;
  const expiresMs = new Date(offerExpiresAt).getTime();
  const nowMs = typeof now === "number" ? now : new Date(now).getTime();
  if (!Number.isFinite(expiresMs) || !Number.isFinite(nowMs)) return 0;
  const diff = expiresMs - nowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / 60_000);
}

export function useMyWaitlist({ enabled = true } = {}) {
  const axiosSecure = useAxiosSecure();

  const query = useQuery({
    queryKey: WAITLIST_QUERY_KEY,
    queryFn: async () => (await axiosSecure.get("/waitlist/mine")).data,
    enabled,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const entries = Array.isArray(query.data) ? query.data : [];

  return {
    entries,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useJoinWaitlist() {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload) => (await axiosSecure.post("/waitlist", payload)).data,
    onSuccess: (_data, payload) => {
      queryClient.invalidateQueries({ queryKey: WAITLIST_QUERY_KEY });
      if (payload?.doctorId) {
        queryClient.invalidateQueries({ queryKey: ["doctor", payload.doctorId] });
      }
    },
  });
}

export function useLeaveWaitlist(doctorId) {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (arg) => {
      const id = typeof arg === "string" ? arg : arg.id;
      await axiosSecure.delete(`/waitlist/${id}`);
    },
    onSuccess: (_data, arg) => {
      queryClient.invalidateQueries({ queryKey: WAITLIST_QUERY_KEY });
      const targetDoctorId = (typeof arg === "object" && arg?.doctorId) || doctorId;
      if (targetDoctorId) {
        queryClient.invalidateQueries({ queryKey: ["doctor", targetDoctorId] });
      } else {
        queryClient.invalidateQueries({ queryKey: ["doctor"] });
      }
    },
  });
}
