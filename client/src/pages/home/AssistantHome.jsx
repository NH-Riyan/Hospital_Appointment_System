import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineMagnifyingGlass,
  HiOutlineXMark,
} from "react-icons/hi2";
import useMe from "../../component/Hooks/useMe";
import {
  useAssistantAction,
  useAssistantDay,
  useAssistedDoctors,
} from "../../component/Assistant/useAssistant";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "../../component/UI";
import {
  addDays,
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
} from "../../utils/dhakaDate";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";
import { formatTime12 } from "../../utils/time12";
import { formatSerial } from "../../utils/serial";

const STORAGE_KEY = "assistant_selected_doctor";

function readStoredDoctorId() {
  try {
    return localStorage.getItem(STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function storeDoctorId(id) {
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage errors (e.g. private mode).
  }
}

function formatCheckedInTime(isoStr) {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString("en-US", {
    timeZone: "Asia/Dhaka",
    hour: "numeric",
    minute: "2-digit",
  });
}

function matchesSearch(item, rawQuery) {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const qLower = trimmed.toLowerCase();
  const patient = item.patient || {};

  // 1. Name substring match (case-insensitive; supports Bangla plain includes).
  if ((patient.fullName || "").toLowerCase().includes(qLower)) {
    return true;
  }

  // 2. Patient code match (case-insensitive, e.g. "p-000007" or "000007"). Needs 4+ characters so a
  // short serial like "7" does not also match every code containing a 7.
  const codeQuery = qLower.replace(/^#/, "");
  if (codeQuery.length >= 4 && (patient.patientCode || "").toLowerCase().includes(codeQuery)) {
    return true;
  }

  // 3. Serial number match (1-3 digits only, optional leading "#").
  const serialMatch = /^#?(\d{1,3})$/.exec(trimmed);
  if (serialMatch && Number(serialMatch[1]) === item.serialNo) {
    return true;
  }

  // 4. Phone digit match (3+ digits after stripping spaces, dashes, optional leading +88/88).
  const noSep = trimmed.replace(/[\s\-()]/g, "");
  const rawDigits = noSep.replace(/\D/g, "");
  const strippedDigits = noSep.replace(/^\+?88/, "").replace(/\D/g, "");
  const hasBdPrefix = /^\+?88/.test(noSep);

  const queryDigitCandidates = [];
  if (rawDigits.length >= 3) queryDigitCandidates.push(rawDigits);
  if (
    hasBdPrefix &&
    strippedDigits.length >= 3 &&
    strippedDigits !== rawDigits
  ) {
    queryDigitCandidates.push(strippedDigits);
  }

  if (queryDigitCandidates.length > 0) {
    const phones = Array.isArray(patient.phones) ? patient.phones : [];
    for (const phone of phones) {
      const phoneDigits = String(phone || "").replace(/\D/g, "");
      if (!phoneDigits) continue;
      for (const candidate of queryDigitCandidates) {
        if (phoneDigits.includes(candidate)) {
          return true;
        }
      }
    }
  }

  return false;
}

function actionErrorBangla(err) {
  const status = err?.response?.status;
  const code = err?.response?.data?.error?.code;

  if (code === "visit_in_progress") {
    return "আরেকজন রোগী এখন ডাক্তারের কাছে আছেন। আগে তার ভিজিট শেষ হোক।";
  }
  if (code === "not_today") {
    return "শুধু আজকের রোগীদের জন্য এটা করা যায়।";
  }
  if (code === "invalid_transition") {
    return "এই রোগীর জন্য এটা এখন করা যাচ্ছে না। লিস্ট রিফ্রেশ হচ্ছে।";
  }
  if (status === 404) {
    return "এই ডাক্তারের লিস্ট আর দেখা যাচ্ছে না।";
  }
  return apiErrorMessage(err, "কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।");
}

function DoctorAvatarInline({ name, photoUrl, size = "md" }) {
  const [failed, setFailed] = useState(false);
  const box = size === "sm" ? "w-9 h-9 text-xs" : "w-11 h-11 text-sm";

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  if (photoUrl && !failed) {
    return (
      <img
        src={photoUrl}
        alt=""
        onError={() => setFailed(true)}
        className={`${box} rounded-full object-cover ring-1 ring-line bg-canvas shrink-0`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${box} rounded-full bg-brand-soft ring-1 ring-line text-brand-strong flex items-center justify-center font-bold shrink-0 select-none`}
    >
      {getInitials(name, "D")}
    </span>
  );
}

function renderStatusBadge(item) {
  if (item.status === "booked") {
    return <StatusBadge tone="warning">Waiting</StatusBadge>;
  }
  if (item.status === "checked_in") {
    const timeStr = formatCheckedInTime(item.checkedInAt);
    return (
      <StatusBadge tone="success">
        {timeStr ? `Arrived ${timeStr}` : "Arrived"}
      </StatusBadge>
    );
  }
  if (item.status === "in_progress") {
    return (
      <span className="inline-flex items-center min-h-[28px] px-2.5 py-1 rounded-[8px] bg-brand text-white text-[13px] font-semibold leading-tight whitespace-nowrap">
        With the doctor
      </span>
    );
  }
  if (item.status === "completed") {
    return <StatusBadge tone="neutral">Seen</StatusBadge>;
  }
  if (item.status === "no_show") {
    return <StatusBadge tone="warning">Not here</StatusBadge>;
  }
  if (item.status === "cancelled") {
    return <StatusBadge tone="danger">Cancelled</StatusBadge>;
  }
  return <StatusBadge tone="neutral">{item.status}</StatusBadge>;
}

// The serial tile at the start of each row; its colour says where the patient is.
const TOKEN_STYLE = {
  in_progress: "bg-brand text-white border-brand",
  checked_in: "bg-[#e6f4ec] text-success border-[#bfe0cd]",
  booked: "bg-surface text-ink border-line",
  no_show: "bg-warn-soft text-warn border-[#f0d7ac]",
  completed: "bg-canvas text-muted border-line",
  cancelled: "bg-canvas text-muted border-line line-through",
};

// Status filters above the list. "waiting" covers booked patients who have not arrived yet.
const FILTERS = [
  ["all", "All"],
  ["booked", "Waiting"],
  ["checked_in", "Arrived"],
  ["in_progress", "With doctor"],
  ["completed", "Seen"],
  ["no_show", "Not here"],
  ["cancelled", "Cancelled"],
];

const ghostAction =
  "inline-flex items-center justify-center min-h-[44px] px-3 rounded-[10px] text-[15px] font-medium text-muted hover:text-ink hover:bg-canvas disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer";

// A day count that also filters the list to the patients it counts.
function DeskCount({ label, value, tone, active, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-w-0 rounded-xl px-1.5 py-2.5 text-center sm:px-3 sm:py-3 transition-colors cursor-pointer lg:text-left ${
        active ? "bg-brand-soft shadow-[inset_0_0_0_1px_var(--color-brand)]" : "hover:bg-canvas"
      }`}
    >
      <span className="flex items-center justify-center gap-1.5 whitespace-nowrap text-[12px] text-muted sm:text-[13px] lg:justify-start">
        <span className={`h-2 w-2 shrink-0 rounded-full ${tone}`} aria-hidden="true" />
        {label}
      </span>
      <span className="mt-0.5 block font-display text-2xl font-semibold tabular-nums text-ink">{value}</span>
    </button>
  );
}

const AssistantHome = () => {
  const { me } = useMe();
  const queryClient = useQueryClient();
  const doctorsQuery = useAssistedDoctors();
  const actionMutation = useAssistantAction();

  const today = dhakaToday();
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedDoctorId, setSelectedDoctorId] = useState(readStoredDoctorId);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [actionError, setActionError] = useState("");
  // Rows waiting on the server, by appointment id -> action. Several rows can be in flight at once.
  const [pendingRows, setPendingRows] = useState({});
  const [highlightedId, setHighlightedId] = useState(null);

  const searchInputRef = useRef(null);
  // Focusing the search on a phone would scroll past the panel and pop the keyboard up.
  const [wideScreen] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  const highlightTimerRef = useRef(null);

  const doctors = useMemo(
    () => doctorsQuery.data ?? me?.assistantFor ?? [],
    [doctorsQuery.data, me?.assistantFor],
  );

  const activeDoctor = useMemo(() => {
    if (doctors.length === 0) return null;
    return doctors.find((d) => d.id === selectedDoctorId) || doctors[0];
  }, [doctors, selectedDoctorId]);

  const activeDoctorId = activeDoctor?.id || "";
  const isToday = selectedDate === today;

  useEffect(() => {
    if (activeDoctorId && activeDoctorId !== selectedDoctorId) {
      setSelectedDoctorId(activeDoctorId);
      storeDoctorId(activeDoctorId);
    }
  }, [activeDoctorId, selectedDoctorId]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const dayQuery = useAssistantDay(activeDoctorId, selectedDate);

  const items = useMemo(() => dayQuery.data?.items ?? [], [dayQuery.data]);
  const stats = dayQuery.data?.stats ?? {
    total: 0,
    waiting: 0,
    checkedIn: 0,
    completed: 0,
    skipped: 0,
    nowServing: null,
  };

  const sortedItems = useMemo(() => {
    const active = [];
    const cancelled = [];
    for (const item of items) {
      if (item.status === "cancelled") cancelled.push(item);
      else active.push(item);
    }
    return [...active, ...cancelled];
  }, [items]);

  const statusCounts = useMemo(() => {
    const counts = { all: items.length };
    for (const item of items) counts[item.status] = (counts[item.status] || 0) + 1;
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    let list = sortedItems;
    if (statusFilter !== "all") list = list.filter((item) => item.status === statusFilter);
    if (query.trim()) list = list.filter((item) => matchesSearch(item, query));
    return list;
  }, [sortedItems, query, statusFilter]);

  // Who is with the doctor now, and who should be called next (arrived first, then booked).
  const boardReady = !dayQuery.isLoading && !dayQuery.isError;
  const withDoctor = items.find((item) => item.status === "in_progress") || null;
  const nextUp = useMemo(() => {
    const bySerial = (a, b) => a.serialNo - b.serialNo;
    const arrived = items.filter((i) => i.status === "checked_in").sort(bySerial);
    if (arrived.length) return arrived[0];
    return items.filter((i) => i.status === "booked").sort(bySerial)[0] || null;
  }, [items]);

  const handleSelectDoctor = (nextId) => {
    setSelectedDoctorId(nextId);
    storeDoctorId(nextId);
    setActionError("");
    setQuery("");
    setStatusFilter("all");
  };

  const handleChangeDate = (nextDate) => {
    setSelectedDate(nextDate);
    setActionError("");
    setStatusFilter("all");
  };

  const triggerHighlight = (id) => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    setHighlightedId(id);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedId(null);
      highlightTimerRef.current = null;
    }, 2000);
  };

  // mutateAsync, not mutate: a second mutate() before the first settles drops the first call's
  // callbacks, which would leave that row stuck as pending.
  const runAction = async (item, action) => {
    if (pendingRows[item.id] || !isToday) return;

    const hadSearch = query.trim().length > 0;
    setActionError("");
    setPendingRows((prev) => ({ ...prev, [item.id]: action }));

    try {
      await actionMutation.mutateAsync({ id: item.id, action });
      if (action === "check-in") {
        if (hadSearch) {
          setQuery("");
          setTimeout(() => {
            searchInputRef.current?.focus();
          }, 0);
        }
        triggerHighlight(item.id);
      }
    } catch (err) {
      const code = err?.response?.data?.error?.code;
      const status = err?.response?.status;
      setActionError(actionErrorBangla(err));
      if (code === "invalid_transition") {
        dayQuery.refetch();
      }
      if (status === 404) {
        queryClient.invalidateQueries({ queryKey: ["assistantDoctors"] });
        queryClient.invalidateQueries({ queryKey: ["me"] });
      }
    } finally {
      setPendingRows((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  if (doctors.length === 0 && doctorsQuery.isLoading) {
    return (
      <div className="app-content">
        <LoadingState label="Loading your desk" />
      </div>
    );
  }

  if (doctors.length === 0 && doctorsQuery.isError) {
    return (
      <div className="app-content">
        <ErrorState
          title="Could not load your doctor list"
          description={apiErrorMessage(
            doctorsQuery.error,
            "Check your connection and try again.",
          )}
          onRetry={doctorsQuery.refetch}
        />
      </div>
    );
  }

  if (doctors.length === 0) {
    return (
      <div className="app-content">
        <EmptyState
          title="You are not assisting any doctor right now"
          description={`Ask the doctor to add your email (${me?.email || "your account email"}) in their profile.`}
        />
      </div>
    );
  }

  const hasQuery = query.trim().length > 0;
  const dayErrorIs404 = dayQuery.error?.response?.status === 404;
  const isFiltered = hasQuery || statusFilter !== "all";
  const clearFilters = () => {
    setQuery("");
    setStatusFilter("all");
    searchInputRef.current?.focus();
  };

  const callNextBlocked = !isToday
    ? "Calling works for today only."
    : withDoctor
      ? `The doctor is with #${formatSerial(withDoctor.serialNo)}. Call the next patient when that visit ends.`
      : "";
  const nextPending = nextUp ? pendingRows[nextUp.id] : "";

  return (
    <div className="app-content space-y-4 sm:space-y-5">
      {/* Page header: whose desk, and which day */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold text-ink sm:text-[28px]">Front desk</h1>
          <p className="mt-0.5 truncate text-[15px] text-muted">
            {doctorDisplayName(activeDoctor.name)}
            {activeDoctor.specialty ? `, ${activeDoctor.specialty}` : ""}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous day"
            onClick={() => handleChangeDate(addDays(selectedDate, -1))}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-line bg-surface text-ink hover:bg-canvas transition-colors cursor-pointer"
          >
            <HiOutlineChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="min-w-[140px] px-1 text-center text-[15px] font-semibold tabular-nums text-ink" aria-live="polite">
            {isToday ? `Today, ${formatDateLabel(selectedDate)}` : formatDateLabel(selectedDate)}
          </span>
          <button
            type="button"
            aria-label="Next day"
            onClick={() => handleChangeDate(addDays(selectedDate, 1))}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-line bg-surface text-ink hover:bg-canvas transition-colors cursor-pointer"
          >
            <HiOutlineChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
          {!isToday && (
            <button type="button" onClick={() => handleChangeDate(today)} className="app-action app-action-secondary app-action-sm ml-1">
              Today
            </button>
          )}
        </div>
      </header>

      {/* Doctor switcher: one tab per doctor (an assistant works for up to 3) */}
      {doctors.length > 1 ? (
        <nav aria-label="Choose doctor" className={`grid gap-2 ${doctors.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
          {doctors.map((doc) => {
            const active = doc.id === activeDoctorId;
            return (
              <button
                key={doc.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectDoctor(doc.id)}
                className={`flex min-h-[56px] min-w-0 items-center gap-2.5 rounded-2xl border px-3 py-2 text-left sm:gap-3 sm:px-3.5 sm:py-2.5 transition-colors cursor-pointer ${
                  active
                    ? "border-brand bg-surface shadow-[inset_0_0_0_1px_var(--color-brand)]"
                    : "border-line bg-surface/70 hover:bg-surface"
                }`}
              >
                <DoctorAvatarInline name={doc.name} photoUrl={doc.photoUrl} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[15px] font-semibold ${active ? "text-brand-strong" : "text-ink"}`}>
                    {doctorDisplayName(doc.name)}
                  </span>
                  {doc.specialty && <span className="block truncate text-[13px] text-muted">{doc.specialty}</span>}
                </span>
              </button>
            );
          })}
        </nav>
      ) : null}

      {!isToday && (
        <p className="app-notice text-sm">Viewing another day. You can look, but check-in and calling work for today only.</p>
      )}

      {/* Dismissible action error banner */}
      {actionError && (
        <div role="alert" className="app-notice app-notice-danger flex items-start justify-between gap-3">
          <span className="text-sm font-medium">{actionError}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setActionError("")}
            className="inline-flex items-center justify-center w-8 h-8 -my-1 -mr-1 rounded-[8px] text-danger hover:bg-white/60 transition-colors shrink-0 cursor-pointer"
          >
            <HiOutlineXMark className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(300px,350px)]">
        {/* Now / next panel: on top on phones, a sticky column on desktop */}
        <aside aria-label="Now and next" className="grid grid-cols-2 gap-3 lg:order-last lg:sticky lg:top-24 lg:grid-cols-1">
          <section aria-labelledby="desk-now" className="min-w-0 rounded-[20px] bg-navy p-3.5 text-white sm:p-4 shadow-[0_10px_30px_rgb(22_61_75/0.16)]">
            <h2 id="desk-now" className="text-[13px] font-medium text-white/70">With the doctor</h2>
            <div className="mt-2.5 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3.5">
              <span
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl font-display text-[22px] font-bold tabular-nums sm:h-16 sm:w-16 sm:text-[28px] ${
                  boardReady && withDoctor ? "bg-brand text-white" : "border border-dashed border-white/25 text-white/40"
                }`}
              >
                {boardReady && withDoctor ? formatSerial(withDoctor.serialNo) : "--"}
              </span>
              <span className="min-w-0">
                <span className="block line-clamp-2 break-words font-display text-[15px] font-semibold leading-snug sm:truncate sm:text-lg">
                  {!boardReady ? "…" : withDoctor ? withDoctor.patient?.fullName || "Patient" : "Nobody right now"}
                </span>
                {boardReady && withDoctor?.patient?.patientCode && (
                  <span className="block text-[13px] tabular-nums text-white/60">{withDoctor.patient.patientCode}</span>
                )}
              </span>
            </div>
          </section>

          <section aria-labelledby="desk-next" className="app-surface min-w-0 p-3.5 sm:p-4">
            <h2 id="desk-next" className="text-[13px] font-medium text-muted">Next to call</h2>
            <div className="mt-2.5 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3.5">
              <span
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl border font-display text-[22px] font-bold tabular-nums sm:h-14 sm:w-14 sm:text-2xl ${
                  boardReady && nextUp ? TOKEN_STYLE[nextUp.status] || TOKEN_STYLE.booked : "border-dashed border-line text-muted"
                }`}
              >
                {boardReady && nextUp ? formatSerial(nextUp.serialNo) : "--"}
              </span>
              <span className="min-w-0">
                <span className="block line-clamp-2 break-words text-[15px] font-semibold leading-snug text-ink sm:truncate sm:text-base">
                  {!boardReady ? "…" : nextUp ? nextUp.patient?.fullName || "Patient" : "Nobody waiting"}
                </span>
                {boardReady && nextUp && (
                  <span className={`block text-[13px] ${nextUp.status === "checked_in" ? "text-success" : "text-warn"}`}>
                    {nextUp.status === "checked_in" ? "Arrived, ready to call" : "Not arrived yet"}
                  </span>
                )}
              </span>
            </div>
            {boardReady && nextUp && (
              <>
                <button
                  type="button"
                  disabled={Boolean(callNextBlocked) || Boolean(nextPending)}
                  onClick={() => runAction(nextUp, "start")}
                  aria-describedby={callNextBlocked ? "desk-next-hint" : undefined}
                  className="app-action mt-3.5 w-full"
                >
                  {nextPending === "start" ? "Calling…" : `Call #${formatSerial(nextUp.serialNo)} in`}
                </button>
                {callNextBlocked && (
                  <p id="desk-next-hint" className="app-help mt-2">
                    {callNextBlocked}
                  </p>
                )}
              </>
            )}
          </section>

          <div aria-label="Day summary, press a count to list those patients" role="group" className="app-surface col-span-2 grid grid-cols-4 gap-1 p-1.5 lg:col-span-1 lg:grid-cols-2">
            {[
              ["booked", "Waiting", stats.waiting, "bg-[#d9902f]"],
              ["checked_in", "Arrived", stats.checkedIn, "bg-success"],
              ["completed", "Seen", stats.completed, "bg-muted"],
              ["no_show", "Not here", stats.skipped, "bg-danger"],
            ].map(([key, label, value, tone]) => (
              <DeskCount
                key={key}
                label={label}
                value={boardReady ? value : "–"}
                tone={tone}
                active={statusFilter === key}
                onClick={() => setStatusFilter(statusFilter === key ? "all" : key)}
              />
            ))}
          </div>
          <p className="app-help col-span-2 px-1 lg:col-span-1">Arrived and Not here come from your Check in and Not here buttons. Press a count to see those patients.</p>
        </aside>

        {/* Appointments: search + status filter, then the list */}
        <section className="app-surface min-w-0 overflow-hidden" aria-labelledby="assistant-list-title">
          <div className="space-y-3 border-b border-line p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="assistant-list-title" className="font-display text-lg font-semibold text-ink">
                Appointments
              </h2>
              <p className="text-sm tabular-nums text-muted">
                {isFiltered ? `${filteredItems.length} of ${items.length} shown` : `${items.length} ${items.length === 1 ? "appointment" : "appointments"}`}
              </p>
            </div>

            <div className="relative">
              <label htmlFor="assistant-patient-search" className="sr-only">
                Find a patient
              </label>
              <HiOutlineMagnifyingGlass
                className="w-5 h-5 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                id="assistant-patient-search"
                type="search"
                autoFocus={isToday && wideScreen}
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a patient by name, phone or serial"
                className="app-input min-h-[50px]! pl-11! pr-12! text-base!"
              />
              {hasQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery("");
                    searchInputRef.current?.focus();
                  }}
                  className="inline-flex items-center justify-center w-10 h-10 rounded-[8px] text-muted hover:text-ink hover:bg-canvas absolute right-1.5 top-1/2 -translate-y-1/2 transition-colors cursor-pointer"
                >
                  <HiOutlineXMark className="w-5 h-5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
              {FILTERS.map(([key, label]) => {
                const count = statusCounts[key] || 0;
                if (key !== "all" && count === 0 && statusFilter !== key) return null;
                const active = statusFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(key)}
                    className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors cursor-pointer ${
                      active ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink/80 hover:bg-canvas"
                    }`}
                  >
                    {label}
                    <span className={`tabular-nums ${active ? "text-white/70" : "text-muted"}`}>{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {dayQuery.isLoading ? (
            <div className="p-4">
              <LoadingState label="Loading appointments" />
            </div>
          ) : dayQuery.isError ? (
            <div className="p-4">
              <ErrorState
                title="Could not load appointments"
                description={
                  dayErrorIs404
                    ? "এই ডাক্তারের লিস্ট আর দেখা যাচ্ছে না।"
                    : apiErrorMessage(dayQuery.error, "Check your connection and try again.")
                }
                onRetry={dayQuery.refetch}
              />
            </div>
          ) : sortedItems.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">No appointments for this day.</p>
          ) : filteredItems.length === 0 ? (
            <div className="space-y-3 px-5 py-10 text-center">
              <p className="text-sm font-semibold text-ink">No matching patients</p>
              <p className="text-sm text-muted">Check the spelling, phone digits or serial number, or clear the filter.</p>
              <button type="button" onClick={clearFilters} className="app-action app-action-secondary app-action-sm">
                Show everyone
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-line" role="list">
              {filteredItems.map((item) => {
                const patient = item.patient || {};
                const isCancelled = item.status === "cancelled";
                const isCompleted = item.status === "completed";
                const isInProgress = item.status === "in_progress";
                const isWaiting = item.status === "booked" || item.status === "checked_in";
                const isRowPending = Boolean(pendingRows[item.id]);
                const isHighlighted = highlightedId === item.id;
                const pendingAction = pendingRows[item.id] || "";

                const phones = [...new Set((Array.isArray(patient.phones) ? patient.phones : []).filter(Boolean))];
                const estTime = isWaiting && item.estimatedTime ? formatTime12(item.estimatedTime) : "";
                const showActions = isToday && !isCancelled && !isCompleted;

                return (
                  <li
                    key={item.id}
                    className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 gap-y-3 px-4 py-4 sm:gap-x-4 sm:px-5 xl:grid-cols-[auto_minmax(0,1fr)_auto] xl:items-center motion-safe:transition-colors motion-safe:duration-300 ${
                      isHighlighted ? "bg-brand-soft" : isInProgress ? "bg-brand-soft/50" : ""
                    } ${isCancelled ? "opacity-65" : ""}`}
                  >
                    {/* Serial token */}
                    <span
                      className={`grid h-14 w-14 place-items-center rounded-xl border font-display text-2xl font-bold tabular-nums ${
                        TOKEN_STYLE[item.status] || TOKEN_STYLE.booked
                      }`}
                      aria-label={`Serial ${formatSerial(item.serialNo)}`}
                    >
                      {formatSerial(item.serialNo)}
                    </span>

                    {/* Who, then contact and timing as labelled facts */}
                    <div className="min-w-0 self-center">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-words font-display text-[17px] font-semibold leading-snug text-ink">
                          {patient.fullName || "Patient"}
                        </span>
                        {renderStatusBadge(item)}
                        {item.type === "report_review" && <StatusBadge tone="neutral">Report review</StatusBadge>}
                      </div>
                      {patient.patientCode && (
                        <p className="mt-0.5 text-sm tabular-nums text-muted">
                          <span className="sr-only">Patient ID </span>
                          {patient.patientCode}
                        </p>
                      )}

                      {(patient.age != null || phones.length > 0 || estTime) && (
                        <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                          {patient.age != null && (
                            <div className="flex gap-1.5">
                              <dt className="text-muted">Age</dt>
                              <dd className="tabular-nums text-ink">{patient.age} y</dd>
                            </div>
                          )}
                          {phones.length > 0 && (
                            <div className="flex gap-1.5">
                              <dt className="text-muted">Phone</dt>
                              <dd className="font-medium tabular-nums text-ink">
                                {phones.map((ph, i) => (
                                  <span key={ph}>
                                    {i > 0 && " / "}
                                    <a href={`tel:${ph}`} className="hover:text-brand hover:underline">
                                      {ph}
                                    </a>
                                  </span>
                                ))}
                              </dd>
                            </div>
                          )}
                          {estTime && (
                            <div className="flex gap-1.5">
                              <dt className="text-muted">Expected</dt>
                              <dd className="tabular-nums text-ink">{estTime}</dd>
                            </div>
                          )}
                        </dl>
                      )}
                    </div>

                    {/* Actions */}
                    {showActions && (
                      <div className="col-span-2 flex flex-wrap items-center gap-1.5 sm:col-span-1 sm:col-start-2 xl:col-start-auto xl:justify-end">
                        {item.status === "booked" && (
                          <>
                            <button type="button" disabled={isRowPending} onClick={() => runAction(item, "check-in")} className="app-action">
                              {pendingAction === "check-in" ? "Checking in…" : "Check in"}
                            </button>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "start")}
                              className="app-action app-action-secondary"
                            >
                              {pendingAction === "start" ? "Calling…" : "Call in"}
                            </button>
                            <button type="button" disabled={isRowPending} onClick={() => runAction(item, "skip")} className={ghostAction}>
                              {pendingAction === "skip" ? "Saving…" : "Not here"}
                            </button>
                          </>
                        )}

                        {item.status === "checked_in" && (
                          <>
                            <button type="button" disabled={isRowPending} onClick={() => runAction(item, "start")} className="app-action">
                              {pendingAction === "start" ? "Calling…" : "Call in"}
                            </button>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "undo-check-in")}
                              className={ghostAction}
                            >
                              {pendingAction === "undo-check-in" ? "Undoing…" : "Undo check-in"}
                            </button>
                            <button type="button" disabled={isRowPending} onClick={() => runAction(item, "skip")} className={ghostAction}>
                              {pendingAction === "skip" ? "Saving…" : "Not here"}
                            </button>
                          </>
                        )}

                        {item.status === "in_progress" && (
                          <>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "return")}
                              className="app-action app-action-secondary"
                            >
                              {pendingAction === "return" ? "Returning…" : "Back to waiting"}
                            </button>
                            <button type="button" disabled={isRowPending} onClick={() => runAction(item, "skip")} className={ghostAction}>
                              {pendingAction === "skip" ? "Saving…" : "Not here"}
                            </button>
                          </>
                        )}

                        {item.status === "no_show" && (
                          <button type="button" disabled={isRowPending} onClick={() => runAction(item, "check-in")} className="app-action">
                            {pendingAction === "check-in" ? "Checking in…" : "Check in"}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

export default AssistantHome;
