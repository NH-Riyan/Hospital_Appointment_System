import { useMemo } from "react";
import axios from "axios";
import { auth } from "../../Firebase/firebase.init";

const baseURL = `${import.meta.env.VITE_API_URL || "http://localhost:3000"}/api`;

const useAxiosSecure = () => {
  // The auth interceptor is attached when the instance is created so it is
  // already in place for requests fired by child effects on first render.
  return useMemo(() => {
    // No default Content-Type: axios sets JSON for plain objects and lets the
    // browser set multipart (with boundary) for FormData.
    const instance = axios.create({ baseURL });

    instance.interceptors.request.use(async (config) => {
      const currentUser = auth.currentUser;
      if (currentUser) {
        // Fresh (auto-refreshed) Firebase ID token per request; never stored.
        try {
          const token = await currentUser.getIdToken();
          config.headers.Authorization = `Bearer ${token}`;
        } catch {
          // Token refresh failed: send without a token (public routes still work; protected ones answer 401).
        }
      }
      return config;
    });

    return instance;
  }, []);
};

export default useAxiosSecure;
