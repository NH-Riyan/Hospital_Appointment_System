import { useEffect, useId, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import SearchField from "../../component/Admin/SearchField";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { apiErrorMessage } from "../../utils/dhakaDate";

const ROLE_TONE = {
  admin: "warning",
  doctor: "success",
  patient: "neutral",
  staff: "neutral",
};

const ROLE_LABEL = {
  admin: "Admin",
  doctor: "Doctor",
  patient: "Patient",
  staff: "Staff",
};

const DOCTOR_STATUS_LABEL = {
  draft: "Draft",
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
};

const UserDetails = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { me } = useMe();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const committedQ = urlQuery.trim();

  const [inputValue, setInputValue] = useState(urlQuery);
  const [actingId, setActingId] = useState(null);
  const searchId = useId();
  const timerRef = useRef(null);
  const lastWrittenRef = useRef(committedQ);

  useEffect(() => {
    if (urlQuery.trim() !== lastWrittenRef.current) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setInputValue(urlQuery);
      lastWrittenRef.current = urlQuery.trim();
    }
  }, [urlQuery]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleSearchChange = (value) => {
    setInputValue(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const trimmed = value.trim();
      lastWrittenRef.current = trimmed;
      setSearchParams(trimmed ? { q: trimmed } : {}, { replace: true });
    }, 300);
  };

  const handleClearSearch = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setInputValue("");
    lastWrittenRef.current = "";
    setSearchParams({}, { replace: true });
  };

  const tooLong = committedQ.length > 100;
  const canSearch = committedQ.length >= 2 && committedQ.length <= 100;

  const {
    data: users = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminUsers", committedQ],
    enabled: canSearch,
    queryFn: async () =>
      (await axiosSecure.get("/admin/users", { params: { q: committedQ } }))
        .data,
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, isActive }) =>
      (await axiosSecure.patch(`/admin/users/${id}`, { isActive })).data,
    onMutate: ({ id }) => setActingId(id),
    onSuccess: async (updated) => {
      queryClient.invalidateQueries({ queryKey: ["adminUsers"] });
      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
      await Swal.fire({
        icon: "success",
        title: updated.isActive ? "Account activated" : "Account deactivated",
        text: `${updated.name}'s account is now ${updated.isActive ? "active" : "disabled"}.`,
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => {
      Swal.fire({
        icon: "error",
        title: "Could not update user",
        text: apiErrorMessage(err, "Failed to update account status."),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setActingId(null),
  });

  const handleToggle = async (userRow) => {
    if (toggleMutation.isPending) return;
    const nextActive = !userRow.isActive;
    const result = await Swal.fire({
      title: nextActive ? "Activate account?" : "Deactivate account?",
      text: nextActive
        ? `Restore access for ${userRow.name} (${userRow.email})?`
        : `Disable access for ${userRow.name} (${userRow.email})? They will be blocked from using the platform.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: nextActive ? "#147d78" : "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: nextActive ? "Yes, activate" : "Yes, deactivate",
      cancelButtonText: "Cancel",
    });
    if (result.isConfirmed) {
      toggleMutation.mutate({ id: userRow.id, isActive: nextActive });
    }
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="User accounts"
          description="Search users by name, email, or patient code (P-000123) and manage account status."
          action={
            <Link
              to="/admin/direct-upload"
              className="app-action app-action-secondary"
            >
              Direct upload
            </Link>
          }
        />

        {/* Search */}
        <div className="app-surface p-4 sm:p-5">
          <SearchField
            id={searchId}
            label="Search users"
            value={inputValue}
            maxLength={100}
            onChange={handleSearchChange}
            onClear={handleClearSearch}
            placeholder="Type at least 2 characters (name, email, or P-000123)…"
            className="max-w-xl"
          />
        </div>

        {/* Results */}
        {tooLong ? (
          <EmptyState
            title="Search query is too long"
            description="Please shorten your search to 100 characters or fewer."
          />
        ) : !canSearch ? (
          <EmptyState
            title="Search for a user"
            description="Enter at least 2 characters to search across names, emails, and patient codes."
          />
        ) : isLoading ? (
          <LoadingState label="Searching users" />
        ) : isError ? (
          <ErrorState
            title="Failed to search users"
            description={apiErrorMessage(
              error,
              "Check your connection and try again.",
            )}
            onRetry={refetch}
          />
        ) : users.length === 0 ? (
          <EmptyState
            title="No matching users"
            description={`No accounts matched "${committedQ}".`}
            action={
              <button
                type="button"
                onClick={handleClearSearch}
                className="app-action app-action-secondary"
              >
                Clear search
              </button>
            }
          />
        ) : (
          <>
            <div className="hidden md:block app-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Details</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isSelf = me?.id && u.id === me.id;
                    const busy = toggleMutation.isPending && actingId === u.id;

                    return (
                      <tr key={u.id}>
                        <td>
                          <p className="font-semibold text-ink text-sm">
                            {u.name}
                            {isSelf && (
                              <span className="ml-2 text-xs font-semibold text-brand-strong">
                                (You)
                              </span>
                            )}
                          </p>
                        </td>
                        <td>
                          <span className="text-sm text-ink break-all">
                            {u.email}
                          </span>
                        </td>
                        <td>
                          <StatusBadge tone={ROLE_TONE[u.role] || "neutral"}>
                            {ROLE_LABEL[u.role] || u.role}
                          </StatusBadge>
                        </td>
                        <td>
                          {u.patientCode ? (
                            <span className="font-mono text-xs text-muted tabular-nums">
                              {u.patientCode}
                            </span>
                          ) : u.doctorStatus ? (
                            <span className="text-xs text-muted">
                              Doctor:{" "}
                              {DOCTOR_STATUS_LABEL[u.doctorStatus] ||
                                u.doctorStatus}
                            </span>
                          ) : (
                            <span className="text-xs text-muted">—</span>
                          )}
                        </td>
                        <td>
                          <StatusBadge tone={u.isActive ? "success" : "danger"}>
                            {u.isActive ? "Active" : "Deactivated"}
                          </StatusBadge>
                        </td>
                        <td className="text-right">
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={toggleMutation.isPending}
                              onClick={() => handleToggle(u)}
                              className={`app-action app-action-sm whitespace-nowrap ${
                                u.isActive ? "app-action-danger" : ""
                              }`}
                            >
                              {busy
                                ? "Updating…"
                                : u.isActive
                                  ? "Deactivate"
                                  : "Activate"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden app-surface divide-y divide-line" role="list">
              {users.map((u) => {
                const isSelf = me?.id && u.id === me.id;
                const busy = toggleMutation.isPending && actingId === u.id;

                return (
                  <li key={u.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink text-sm truncate">
                          {u.name}
                          {isSelf && (
                            <span className="ml-1.5 text-xs font-semibold text-brand-strong">
                              (You)
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted break-all">{u.email}</p>
                      </div>
                      <StatusBadge tone={u.isActive ? "success" : "danger"}>
                        {u.isActive ? "Active" : "Deactivated"}
                      </StatusBadge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                        <StatusBadge tone={ROLE_TONE[u.role] || "neutral"}>
                          {ROLE_LABEL[u.role] || u.role}
                        </StatusBadge>
                        {u.patientCode ? (
                          <span className="font-mono tabular-nums">
                            {u.patientCode}
                          </span>
                        ) : u.doctorStatus ? (
                          <span>
                            Doctor:{" "}
                            {DOCTOR_STATUS_LABEL[u.doctorStatus] ||
                              u.doctorStatus}
                          </span>
                        ) : null}
                      </div>

                      {!isSelf && (
                        <button
                          type="button"
                          disabled={toggleMutation.isPending}
                          onClick={() => handleToggle(u)}
                          className={`app-action app-action-sm ${
                            u.isActive ? "app-action-danger" : ""
                          }`}
                        >
                          {busy
                            ? "Updating…"
                            : u.isActive
                              ? "Deactivate"
                              : "Activate"}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  );
};

export default UserDetails;
