import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { StatusBadge } from "../UI";

const AdminDoctorAssistants = ({ doctorId }) => {
  const axiosSecure = useAxiosSecure();

  const {
    data: assistants = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminDoctorAssistants", doctorId],
    queryFn: async () =>
      (await axiosSecure.get(`/admin/doctors/${doctorId}/assistants`)).data,
  });

  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-[15px] font-semibold text-ink">Assistants</h4>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted">Loading assistants…</p>
      ) : isError ? (
        <div className="app-notice app-notice-danger text-sm flex flex-wrap items-center justify-between gap-2">
          <span>
            {apiErrorMessage(error, "Assistants could not be loaded.")}
          </span>
          <button
            type="button"
            className="app-action app-action-secondary app-action-sm"
            onClick={() => refetch()}
          >
            Try again
          </button>
        </div>
      ) : assistants.length === 0 ? (
        <p className="text-sm text-muted">
          This doctor has not added any assistants.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-[12px] border border-line">
          {assistants.map((assistant) => (
            <li key={assistant.id} className="p-3.5 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink break-words">
                  {assistant.name || "Name not given"}
                </span>
                <StatusBadge tone={assistant.registered ? "success" : "warning"}>
                  {assistant.registered
                    ? "Account created"
                    : "Invited, not signed up yet"}
                </StatusBadge>
              </div>
              <p className="text-[13px] text-muted tabular-nums">
                {assistant.phone ? (
                  <a
                    href={`tel:${assistant.phone.replace(/[^\d+]/g, "")}`}
                    className="hover:text-ink underline-offset-2 hover:underline"
                  >
                    {assistant.phone}
                  </a>
                ) : (
                  "—"
                )}
              </p>
              <p className="text-[13px] text-muted break-all">
                {assistant.email}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default AdminDoctorAssistants;
