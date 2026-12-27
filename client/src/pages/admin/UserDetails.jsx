import { useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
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

function userInitials(name = "") {
  return (
    name
      .split(/\s+/)
      .filter((w) => w && !/^dr\.?$/i.test(w))
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "?"
  );
}

// Same card shape as the doctor cards on the Doctors page.
function UserCard({ user, isSelf, detail, action }) {
  return (
    <li className="relative flex flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-[var(--card-shadow)]">
      <span
        className={`h-1 w-full ${user.isActive ? "bg-[#1f6f4a]" : "bg-[#a33d3d]"}`}
        aria-hidden="true"
      />
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start gap-3.5">
          <span
            className="grid h-14 w-14 shrink-0 place-items-center rounded-[12px] bg-[#e8f3f2] text-[17px] font-semibold text-[#0f6662]"
            aria-hidden="true"
          >
            {userInitials(user.name)}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[16px] font-semibold text-ink">
              {user.name}
              {isSelf && (
                <span className="ml-1.5 text-xs font-semibold text-brand-strong">(You)</span>
              )}
            </h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <StatusBadge tone={ROLE_TONE[user.role] || "neutral"}>
                {ROLE_LABEL[user.role] || user.role}
              </StatusBadge>
              <StatusBadge tone={user.isActive ? "success" : "danger"}>
                {user.isActive ? "Active" : "Deactivated"}
              </StatusBadge>
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-y-2.5 rounded-[10px] bg-canvas px-3.5 py-3 text-[13px]">
          <div className="min-w-0">
            <dt className="text-muted">Email</dt>
            <dd className="truncate font-medium text-ink" title={user.email || undefined}>
              {user.email}
            </dd>
          </div>
          {detail && (
            <div className="min-w-0">
              <dt className="text-muted">{detail[0]}</dt>
              <dd className="truncate font-medium text-ink tabular-nums">{detail[1]}</dd>
            </div>
          )}
        </dl>

        {action && (
          <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line pt-4">
            {action}
          </div>
        )}
      </div>
    </li>
  );
}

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
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" role="list">
              {users.map((u) => {
                const isSelf = me?.id && u.id === me.id;
                const busy = toggleMutation.isPending && actingId === u.id;
                const canToggle = !isSelf && !(u.role === "admin" && u.isActive);
                const detail = u.patientCode
                  ? ["Patient code", u.patientCode]
                  : u.doctorStatus
                    ? ["Doctor status", DOCTOR_STATUS_LABEL[u.doctorStatus] || u.doctorStatus]
                    : null;

                return (
                  <UserCard
                    key={u.id}
                    user={u}
                    isSelf={isSelf}
                    detail={detail}
                    action={
                      canToggle && (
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
                      )
                    }
                  />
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
