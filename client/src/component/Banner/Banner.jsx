import React, { useState, useRef, useEffect } from "react";
import banner from "../../assets/banner.jpg";
import { useSearchParams } from "react-router";
import { FiSearch } from "react-icons/fi";
import { IoClose } from "react-icons/io5";
import { MdOutlineLocalHospital } from "react-icons/md";
import { TbChevronDown } from "react-icons/tb";
import { BsCheckCircleFill } from "react-icons/bs";
import { useDepartments, useDoctorSearch } from "../Hooks/useDoctorSearch";
import { addDays, apiErrorMessage, dhakaToday, formatDateLabel } from "../../utils/dhakaDate";
import DoctorCard from "../Card/DoctorCard";
import { EmptyState } from "../UI";

const SORT_OPTIONS = [
  { value: "name_asc", label: "Name (A–Z)" },
  { value: "fee_asc", label: "Lowest fee" },
  { value: "experience_desc", label: "Most experienced" },
];

// Integer >= 0 (and <= 1,000,000) as a string, or "" (dropped).
const cleanInt = (v) => {
  if (v == null || v === "") return "";
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1_000_000 ? String(Math.floor(n)) : "";
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sanitise every URL-read value so a hand-edited link can't make the server answer 400.
const cleanParams = (params, today, lastBookable) => {
  const rawDate = params.get("availableOn") || "";
  const rawDept = params.get("departmentId") || "";
  const rawSort = params.get("sort") || "";
  const rawPage = Number(params.get("page"));
  return {
    q: (params.get("q") || "").trim().slice(0, 100),
    departmentId: UUID_RE.test(rawDept) ? rawDept : "",
    availableOn: /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && rawDate >= today && rawDate <= lastBookable ? rawDate : "",
    maxFee: cleanInt(params.get("maxFee")),
    minExperience: cleanInt(params.get("minExperience")),
    sort: SORT_OPTIONS.some((o) => o.value === rawSort) ? rawSort : "name_asc",
    page: Number.isFinite(rawPage) ? Math.min(10000, Math.max(1, Math.floor(rawPage))) : 1,
  };
};

const Banner = () => {
  // Search state lives in the URL so it can be shared, reloaded and survives back/forward.
  const [searchParams, setSearchParams] = useSearchParams();
  const today = dhakaToday();
  const tomorrow = addDays(today, 1);
  const lastBookable = addDays(today, 6);
  const { q: urlQuery, departmentId, availableOn, maxFee, minExperience, sort, page } = cleanParams(
    searchParams,
    today,
    lastBookable,
  );
  // react-router's setSearchParams(fn) is not a queued updater: it closes over the searchParams of the
  // render that created it. A debounce timer would therefore overwrite newer filters. Keep the latest
  // params in a ref (also updated on every write) and always build the next value from it.
  const paramsRef = useRef(searchParams);
  paramsRef.current = searchParams;

  const [query, setQuery] = useState(urlQuery);
  const [specOpen, setSpecOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState("");
  const specRef = useRef(null);

  const { data: departments = [], isError: deptError } = useDepartments();
  const selectedDept = departments.find((d) => d.id === departmentId) || null;
  const selectedSpecialty = selectedDept?.name || null;

  const hasSearch = Boolean(
    urlQuery || departmentId || availableOn || maxFee || minExperience || sort !== "name_asc",
  );

  const {
    isPending,
    isPlaceholderData,
    isError,
    error,
    refetch,
    data,
  } = useDoctorSearch(
    { q: urlQuery, departmentId, availableOn, maxFee, minExperience, sort, page, pageSize: 12 },
    hasSearch,
  );
  const results = data?.items || [];
  const total = data?.total || 0;
  const pageSize = data?.pageSize || 12;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // Merge a patch into the URL params; any filter change goes back to page 1.
  const updateParams = (patch, { keepPage = false } = {}) => {
    const next = new URLSearchParams(paramsRef.current);
    Object.entries(patch).forEach(([k, v]) => {
      if (v === "" || v == null) next.delete(k);
      else next.set(k, String(v));
    });
    if (!keepPage && !("page" in patch)) next.delete("page");
    if (next.get("sort") === "name_asc") next.delete("sort");
    paramsRef.current = next;
    setSearchParams(next, { replace: true });
  };

  const handleSearch = (e) => {
    e.preventDefault();
    updateParams({ q: query.trim() });
  };

  useEffect(() => {
    const onDocClick = (e) => {
      if (specRef.current && !specRef.current.contains(e.target)) {
        setSpecOpen(false);
        setFilterQuery("");
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Debounce typing into the URL.
  useEffect(() => {
    if (query.trim() === urlQuery) return;
    const timer = setTimeout(() => updateParams({ q: query.trim() }), 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // If the URL changes externally (back/forward, shared link), re-sync the text box.
  useEffect(() => {
    setQuery(urlQuery);
  }, [urlQuery]);

  const filtered = departments.filter((d) =>
    d.name.toLowerCase().includes(filterQuery.toLowerCase()),
  );
  const quickDepartments = departments.slice(0, 5);

  const chooseSpecialty = (dept) => {
    setSpecOpen(false);
    setFilterQuery("");
    updateParams({ departmentId: dept.id, q: query.trim() });
  };

  const clearSpecialty = (e) => {
    e.stopPropagation();
    updateParams({ departmentId: "" });
  };

  const handleQuickTag = (dept) => {
    updateParams({ departmentId: departmentId === dept.id ? "" : dept.id });
  };

  const clearAll = () => {
    setQuery("");
    paramsRef.current = new URLSearchParams();
    setSearchParams({}, { replace: true });
  };

  return (
    <div className="w-full">
      {/* ── Hero ── */}
      <div className="relative rounded-xl border border-line bg-navy min-h-[360px] sm:min-h-[400px] flex flex-col justify-center">
        <img
          src={banner}
          alt="Hospital Banner"
          className="absolute inset-0 w-full h-full rounded-xl object-cover"
        />
        <div className="absolute inset-0 rounded-xl bg-navy/75" aria-hidden="true" />

        <div className="relative z-10 flex flex-col justify-center px-5 py-8 sm:px-10 md:px-14 gap-5">
          <div>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white leading-tight tracking-tight">
              Find the Right Doctor,
              <br />
              Right Away
            </h1>
            <p className="text-white/85 mt-2 text-sm sm:text-base max-w-xl">
              Search from our verified specialists across all departments
            </p>
          </div>

          <div className="relative max-w-2xl" ref={specRef}>
            <form
              onSubmit={handleSearch}
              className="flex flex-wrap sm:flex-nowrap items-center bg-white rounded-lg border border-line p-1.5 gap-2"
            >
              <button
                type="button"
                onClick={() => setSpecOpen((o) => !o)}
                disabled={deptError}
                title={deptError ? "Couldn't load departments" : undefined}
                aria-expanded={specOpen}
                aria-haspopup="listbox"
                className={`flex items-center gap-2 rounded-md px-3 py-2.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                  selectedSpecialty
                    ? "bg-brand text-white border-brand hover:bg-brand-strong"
                    : "bg-brand-soft text-navy border-line hover:bg-slate-100"
                }`}
              >
                <MdOutlineLocalHospital className="text-base shrink-0" aria-hidden="true" />
                {selectedSpecialty ? (
                  <>
                    <span className="max-w-[120px] truncate">
                      {selectedSpecialty}
                    </span>
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label="Clear specialty"
                      onClick={clearSpecialty}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          clearSpecialty(e);
                        }
                      }}
                      className="ml-1 hover:opacity-75 transition-opacity inline-flex items-center"
                    >
                      <IoClose className="text-base" />
                    </span>
                  </>
                ) : (
                  <>
                    <span>{deptError ? "Couldn't load departments" : "Specialty"}</span>
                    <TbChevronDown
                      className={`text-base transition-transform duration-200 ${specOpen ? "rotate-180" : ""}`}
                      aria-hidden="true"
                    />
                  </>
                )}
              </button>

              <div className="hidden sm:block w-px h-7 bg-line shrink-0" aria-hidden="true" />

              <input
                type="text"
                aria-label="Search by doctor name"
                placeholder="Search by doctor name…"
                maxLength={100}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="flex-1 bg-transparent outline-none text-sm text-ink placeholder:text-muted px-2 py-2 min-w-0"
              />

              {hasSearch && isPending && (
                <span
                  className="loading loading-spinner loading-sm text-brand shrink-0"
                  role="status"
                  aria-label="Searching"
                />
              )}

              <button
                type="submit"
                className="app-action shrink-0 w-full sm:w-auto"
              >
                <FiSearch className="text-base" aria-hidden="true" />
                Search
              </button>
            </form>

            {specOpen && (
              <div className="absolute top-[calc(100%+8px)] left-0 w-full sm:w-72 bg-white rounded-lg border border-line shadow-md z-50 overflow-hidden">
                <div className="p-2.5 border-b border-line">
                  <input
                    type="text"
                    aria-label="Filter specialties"
                    placeholder="Filter specialties…"
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    autoFocus
                    className="app-input min-h-[36px] py-1.5 text-sm"
                  />
                </div>
                <ul role="listbox" className="max-h-56 overflow-y-auto py-1.5 px-1.5">
                  {filtered.length === 0 && (
                    <li className="text-center text-muted text-sm py-4">
                      No specialty found
                    </li>
                  )}
                  {filtered.map((dept) => (
                    <li
                      key={dept.id}
                      role="option"
                      aria-selected={departmentId === dept.id}
                      onClick={() => chooseSpecialty(dept)}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-md cursor-pointer text-sm font-medium transition-colors ${
                        departmentId === dept.id
                          ? "bg-brand-soft text-navy font-semibold"
                          : "text-ink hover:bg-slate-50"
                      }`}
                    >
                      <MdOutlineLocalHospital className="text-base shrink-0 text-muted" aria-hidden="true" />
                      <span className="flex-1 truncate">{dept.name}</span>
                      {departmentId === dept.id && (
                        <BsCheckCircleFill className="text-brand text-sm shrink-0" aria-hidden="true" />
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {quickDepartments.map((dept) => {
              const isActive = departmentId === dept.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => handleQuickTag(dept)}
                  aria-pressed={isActive}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
                    isActive
                      ? "bg-brand border-brand text-white"
                      : "bg-white/15 border-white/30 text-white hover:bg-white/25"
                  }`}
                >
                  {dept.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Filters ── */}
      <div className="mt-6 app-surface p-4 flex flex-wrap items-end gap-x-5 gap-y-4">
        <div className="app-field">
          <span className="app-label">Available on</span>
          <div className="flex flex-wrap items-center gap-2">
            {[
              { label: "Today", value: today },
              { label: "Tomorrow", value: tomorrow },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => updateParams({ availableOn: availableOn === chip.value ? "" : chip.value })}
                aria-pressed={availableOn === chip.value}
                className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer border transition-colors ${
                  availableOn === chip.value
                    ? "bg-brand border-brand text-white"
                    : "bg-white border-line text-ink hover:bg-slate-50"
                }`}
              >
                {chip.label}
              </button>
            ))}
            <input
              type="date"
              aria-label="Pick an available date"
              min={today}
              max={lastBookable}
              value={availableOn}
              onChange={(e) => {
                const v = e.target.value;
                updateParams({ availableOn: v >= today && v <= lastBookable ? v : "" });
              }}
              className="app-input min-h-[38px] py-1.5 text-xs w-auto"
            />
            {availableOn && (
              <span className="text-xs text-muted">{formatDateLabel(availableOn)}</span>
            )}
          </div>
        </div>

        <div className="app-field w-full sm:w-32">
          <label htmlFor="banner-max-fee" className="app-label">Max fee (৳)</label>
          <input
            id="banner-max-fee"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            placeholder="Any"
            value={maxFee}
            onChange={(e) => updateParams({ maxFee: cleanInt(e.target.value) })}
            className="app-input min-h-[38px] py-1.5 text-sm"
          />
        </div>

        <div className="app-field w-full sm:w-36">
          <label htmlFor="banner-min-exp" className="app-label">Min experience (yrs)</label>
          <input
            id="banner-min-exp"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            placeholder="Any"
            value={minExperience}
            onChange={(e) => updateParams({ minExperience: cleanInt(e.target.value) })}
            className="app-input min-h-[38px] py-1.5 text-sm"
          />
        </div>

        <div className="app-field w-full sm:w-44">
          <label htmlFor="banner-sort" className="app-label">Sort by</label>
          <select
            id="banner-sort"
            value={sort}
            onChange={(e) => updateParams({ sort: e.target.value })}
            className="app-input min-h-[38px] py-1.5 text-sm"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Search Results ── */}
      {hasSearch && (
        <div className="mt-8">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="app-section-title">
              {isPending || isPlaceholderData
                ? "Searching…"
                : `${total} doctor${total !== 1 ? "s" : ""} found`}
            </h2>
            <button
              type="button"
              onClick={clearAll}
              className="app-action app-action-secondary app-action-sm"
            >
              <IoClose aria-hidden="true" /> Clear results
            </button>
          </div>

          {/* Error */}
          {isError && (
            <div className="app-notice app-notice-danger flex flex-wrap items-center justify-between gap-3" role="alert">
              <span>{apiErrorMessage(error)}</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="app-action app-action-secondary app-action-sm" onClick={() => refetch()}>
                  Try again
                </button>
                <button type="button" className="app-action app-action-secondary app-action-sm" onClick={clearAll}>
                  Clear filters
                </button>
              </div>
            </div>
          )}

          {/* Skeleton loaders — match DoctorCard shape */}
          {isPending && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="app-surface overflow-hidden animate-pulse"
                >
                  <div className="p-5 space-y-4">
                    <div className="flex gap-4">
                      <div className="w-[68px] h-[76px] rounded-md bg-slate-200 shrink-0" />
                      <div className="flex-1 space-y-2 pt-1">
                        <div className="h-4 bg-slate-200 rounded w-3/4" />
                        <div className="h-4 bg-slate-100 rounded w-2/4" />
                        <div className="h-3 bg-slate-100 rounded w-1/3" />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="h-3 bg-slate-100 rounded w-2/3" />
                      <div className="h-3 bg-slate-100 rounded w-1/2" />
                    </div>
                    <div className="h-px bg-line" />
                    <div className="flex gap-2">
                      <div className="flex-1 h-9 bg-slate-100 rounded-md" />
                      <div className="flex-1 h-9 bg-slate-200 rounded-md" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* No results */}
          {!isPending && !isError && results.length === 0 && (
            <EmptyState
              title="No doctors found"
              description="Try a different name, department or filter"
              action={
                <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                  {total > 0 && page > 1 && (
                    <button
                      type="button"
                      onClick={() => updateParams({ page: "" }, { keepPage: true })}
                      className="app-action app-action-sm"
                    >
                      Back to page 1
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={clearAll}
                    className="app-action app-action-secondary app-action-sm"
                  >
                    Clear search
                  </button>
                </div>
              }
            />
          )}

          {/* Doctor Cards Grid : mapped from results */}
          {!isPending && !isError && results.length > 0 && (
            <div
              className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 transition-opacity ${isPlaceholderData ? "opacity-50 pointer-events-none" : ""}`}
              aria-busy={isPlaceholderData}
            >
              {results.map((doctor) => (
                <DoctorCard key={doctor.id} doctor={doctor} date={availableOn} />
              ))}
            </div>
          )}

          {/* Pagination */}
          {!isError && total > pageSize && (
            <div className="flex items-center justify-center gap-3 mt-8">
              <button
                type="button"
                className="app-action app-action-secondary app-action-sm"
                disabled={page <= 1}
                onClick={() => updateParams({ page: page - 1 }, { keepPage: true })}
              >
                Previous
              </button>
              <span className="text-sm text-muted">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className="app-action app-action-secondary app-action-sm"
                disabled={page >= totalPages}
                onClick={() => updateParams({ page: page + 1 }, { keepPage: true })}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Banner;