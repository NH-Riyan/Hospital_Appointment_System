import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";

export const RELATION_LABELS = {
  self: "You",
  father: "Father",
  mother: "Mother",
  child: "Child",
  spouse: "Spouse",
  sibling: "Sibling",
  other: "Other",
};

export default function useFamily() {
  const axiosSecure = useAxiosSecure();

  const query = useQuery({
    queryKey: ["family"],
    queryFn: async () => (await axiosSecure.get("/patients/family")).data,
    staleTime: 60 * 1000,
  });

  const family = Array.isArray(query.data) ? query.data : [];
  const self = family.find((p) => p.relation === "self") || null;
  const members = family.filter((p) => p.relation !== "self");

  return {
    family,
    self,
    members,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}
