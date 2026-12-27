import { useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { HiChevronRight } from "react-icons/hi2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import DoctorAvatar from "../Appointment/DoctorAvatar";
import Pagination from "./Pagination";
import SearchField from "./SearchField";
import { EmptyState, ErrorState, LoadingState } from "../UI";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { doctorDisplayName } from "../../utils/doctorName";

export const DOCTOR_PAGE_SIZE = 5;

// Non-zero counts take their status colour; zero stays quiet.
const STATS = [
  ["booked", "Upcoming", "text-[#8f4c0f]"],
  ["completed", "Completed", "text-[#1f6f4a]"],
  ["cancelled", "Cancelled", "text-[#a33d3d]"],
  ["noShow", "No-show", "text-[#163d4b]"],
];

function Count({ value, tone, size = "text-lg" }) {
  return value > 0 ? (
    <span className={`font-bold ${size} ${tone}`}>{value}</span>
  ) : (
    <span className={`font-semibold text-[#9aaba8] ${size}`}>0</span>
  );
}

const ROW_GRID =
  "lg:grid-cols-[minmax(0,1fr)_repeat(4,5.5rem)_6.5rem_1rem] lg:gap-x-4";

function DoctorRow({ doc, sharePct, onOpen }) {
  const name = doctorDisplayName(doc.name);
  return (
    <button
      type="button"
      onClick={() => onOpen(doc)}
      className={`group w-full text-left px-4 sm:px-5 py-4 grid grid-cols-[minmax(0,1fr)_auto] ${ROW_GRID} items-center gap-x-4 gap-y-3 cursor-pointer transition-colors hover:bg-[#f8fbfa] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand`}
    >
      <span className="flex items-center gap-3 min-w-0">
        <DoctorAvatar doctor={doc} size="md" />
        <span className="block min-w-0">
          <span className="block font-semibold text-ink text-sm truncate group-hover:text-brand-strong transition-colors">
            {name}
          </span>
          {doc.specialty && (
            <span className="block text-xs text-muted truncate">{doc.specialty}</span>
          )}
          {doc.email && (
            <span className="block text-xs text-muted truncate">{doc.email}</span>
          )}
        </span>
      </span>

      {STATS.map(([key, , color]) => (
        <span
          key={key}
          className="hidden lg:block text-center tabular-nums"
        >
          <Count value={doc[key]} tone={color} />
        </span>
      ))}

      <span className="text-right lg:text-center tabular-nums">
        <span className="block font-display text-xl font-bold text-ink leading-none">{doc.total}</span>
        <span className="block text-xs text-muted mt-1">{sharePct}% of all</span>
      </span>

      <HiChevronRight
        className="hidden lg:block w-4 h-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand"
        aria-hidden="true"
      />

      <span className="lg:hidden col-span-2 grid grid-cols-4 gap-2 text-xs text-muted tabular-nums">
        {STATS.map(([key, label, color]) => (
          <span key={key} className="block text-center">
            <span className="block">
              <Count value={doc[key]} tone={color} size="text-base" />
            </span>
            {label}
          </span>
        ))}
      </span>
    </button>
  );
}

/**
 * Doctors with appointments in the range, 5 per page, searchable by name or email.
 * Clicking a doctor calls onOpen(row) so the page can show that doctor's appointments.
 */
const ByDoctorSection = ({ from, to, onOpen }) => {
  const axiosSecure = useAxiosSecure();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchId = useId();
  const urlQ = (searchParams.get("dq") || "").trim();
  const page = Math.max(1, Number.parseInt(searchParams.get("dpage") || "1", 10) || 1);

  const [searchInput, setSearchInput] = useState(urlQ);
  const timerRef = useRef(null);
  const rangeRef = useRef(`${from}|${to}`);

  const setParams = (patch) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v === undefined || v === null || v === "" || (k === "dpage" && v === 1)) next.delete(k);
          else next.set(k, String(v));
        }
        return next;
      },
      { replace: true },
    );
  };

  // A new date range starts the doctor list from page 1.
  useEffect(() => {
    const key = `${from}|${to}`;
    if (rangeRef.current !== key) {
      rangeRef.current = key;
      if (page !== 1) setParams({ dpage: 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  useEffect(() => () => timerRef.current && clearTimeout(timerRef.current), []);

  const handleSearch = (value) => {
    setSearchInput(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setParams({ dq: value.trim(), dpage: 1 });
    }, 300);
  };

  const clearSearch = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setSearchInput("");
    setParams({ dq: "", dpage: 1 });
  };

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["adminAppointmentsByDoctor", from, to, urlQ, page],
    queryFn: async () => {
      const params = { from, to, page, limit: DOCTOR_PAGE_SIZE };
      if (urlQ) params.q = urlQ;
      return (await axiosSecure.get("/admin/appointments/by-doctor", { params })).data;
    },
    placeholderData: (prev) => prev,
  });

  const items = data?.items || [];
  const total = data?.total || 0;
  const rangeTotal = data?.rangeTotal || 0;

  // Past the last page (e.g. after data changed): step back to the last one.
  useEffect(() => {
    if (data && items.length === 0 && total > 0 && page > 1) {
      setParams({ dpage: Math.ceil(total / DOCTOR_PAGE_SIZE) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const share = (doc) => (rangeTotal > 0 ? Math.round((doc.total / rangeTotal) * 100) : 0);

  return (
    <section className="space-y-3" aria-labelledby="by-doctor-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="by-doctor-heading" className="app-section-title">
            By doctor
          </h2>
          <p className="text-sm text-muted mt-0.5">
            Click a doctor to see their appointments in this range.
          </p>
        </div>
        <SearchField
          id={searchId}
          label="Search doctor"
          hideLabel
          value={searchInput}
          maxLength={100}
          onChange={handleSearch}
          onClear={clearSearch}
          placeholder="Doctor name or email…"
          className="w-full sm:w-72"
        />
      </div>

      {isLoading ? (
        <LoadingState label="Loading doctor breakdown" />
      ) : isError ? (
        <ErrorState
          title="Failed to load doctor breakdown"
          description={apiErrorMessage(error, "Check your connection and try again.")}
          onRetry={refetch}
        />
      ) : items.length === 0 ? (
        urlQ ? (
          <EmptyState
            title={`No doctor matches “${urlQ}”`}
            description="Search by the doctor's name or email address."
            action={
              <button type="button" onClick={clearSearch} className="app-action app-action-secondary">
                Clear search
              </button>
            }
          />
        ) : (
          <EmptyState
            title="No doctor appointments in this range"
            description="Choose a wider date range to inspect doctor workload."
          />
        )
      ) : (
        <div className={isFetching ? "opacity-70 transition-opacity" : "transition-opacity"}>
          <div className="app-surface p-0 overflow-hidden">
            <div
              className={`hidden lg:grid ${ROW_GRID} items-center px-5 py-2.5 border-b border-line bg-[#e8f3f2] text-[13px] font-semibold text-[#0f6662]`}
              aria-hidden="true"
            >
              <span>Doctor</span>
              {STATS.map(([key, label]) => (
                <span key={key} className="text-center">
                  {label}
                </span>
              ))}
              <span className="text-center">Total</span>
              <span />
            </div>
            <ul className="divide-y divide-line" role="list">
              {items.map((doc) => (
                <li key={doc.doctorId}>
                  <DoctorRow doc={doc} sharePct={share(doc)} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          </div>
          <Pagination
            page={page}
            limit={DOCTOR_PAGE_SIZE}
            total={total}
            disabled={isFetching}
            onPageChange={(next) => setParams({ dpage: next })}
          />
        </div>
      )}
    </section>
  );
};

export default ByDoctorSection;
