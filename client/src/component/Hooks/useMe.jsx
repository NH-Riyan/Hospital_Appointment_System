import { useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "./useAxiosSecure";

// Role and profile come only from the server (GET /api/me).
const useMe = () => {
  const { user, loading: authLoading } = useContext(AuthContext);
  const axiosSecure = useAxiosSecure();
  const uid = user?.uid;

  const query = useQuery({
    queryKey: ["me", uid],
    enabled: !!uid,
    staleTime: 60_000,
    retry: (count, error) => {
      const status = error.response?.status;
      return count < 2 && status !== 404 && status !== 403;
    },
    queryFn: async () => {
      try {
        const res = await axiosSecure.get("/me");
        return { me: res.data, notRegistered: false, disabled: false, emailNotVerified: false };
      } catch (error) {
        const status = error.response?.status;
        const code = error.response?.data?.error?.code;
        if (status === 404 && code === "not_registered") {
          return { me: null, notRegistered: true, disabled: false, emailNotVerified: false };
        }
        if (status === 403 && code === "account_disabled") {
          return { me: null, notRegistered: false, disabled: true, emailNotVerified: false };
        }
        if (status === 403 && code === "email_not_verified") {
          return { me: null, notRegistered: false, disabled: false, emailNotVerified: true };
        }
        throw error;
      }
    },
  });

  return {
    me: query.data?.me ?? null,
    isLoading: authLoading || (!!uid && query.isPending),
    notRegistered: query.data?.notRegistered ?? false,
    disabled: query.data?.disabled ?? false,
    emailNotVerified: query.data?.emailNotVerified ?? false,
    isError: query.isError,
    refetch: query.refetch,
  };
};

export default useMe;
