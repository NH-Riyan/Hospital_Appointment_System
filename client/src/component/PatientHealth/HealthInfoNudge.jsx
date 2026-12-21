import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";

// Patient, upcoming visit: if their own profile has no allergies or history yet, ask them to add it
// so the doctor sees it before prescribing.
const HealthInfoNudge = ({ appointment }) => {
  const axiosSecure = useAxiosSecure();
  const open = appointment.status === "booked" || appointment.status === "checked_in";
  const { data: profile } = useQuery({
    queryKey: ["patientProfile"],
    queryFn: async () => (await axiosSecure.get("/patients/me")).data,
    enabled: open,
    staleTime: 60_000,
  });

  if (!open || !profile || profile.id !== appointment.patient?.id) return null;
  if (profile.allergies?.trim() || profile.medicalHistory?.trim()) return null;

  return (
    <p className="app-notice text-sm flex flex-wrap items-center justify-between gap-2" role="note">
      <span>Add any allergies or long-term conditions so the doctor sees them before prescribing.</span>
      <Link to="/dashboard/profile" className="app-action app-action-secondary app-action-sm">
        Add health information
      </Link>
    </p>
  );
};

export default HealthInfoNudge;
