import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "./useAxiosSecure";

export const useDepartments = () => {
  const axiosSecure = useAxiosSecure();
  return useQuery({
    queryKey: ["departments"],
    queryFn: async () => (await axiosSecure.get("/departments")).data,
    staleTime: 1000 * 60 * 10,
  });
};

// params: { q, departmentId, availableOn, maxFee, minExperience, sort, page, pageSize } (empty values are skipped)
export const useDoctorSearch = (params, enabled = true) => {
  const axiosSecure = useAxiosSecure();
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== "" && v != null));
  return useQuery({
    queryKey: ["doctors", clean],
    queryFn: async () => (await axiosSecure.get("/doctors", { params: clean })).data,
    enabled,
    placeholderData: (prev) => prev,
    staleTime: 1000 * 10,
  });
};
