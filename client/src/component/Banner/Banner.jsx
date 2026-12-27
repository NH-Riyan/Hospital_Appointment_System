import { useState, useRef, useEffect } from "react";
import banner from "../../assets/banner.jpg";
import { useSearchParams } from "react-router";
import { FiSearch } from "react-icons/fi";
import { HiChevronRight } from "react-icons/hi2";
import { IoClose } from "react-icons/io5";
import { MdOutlineLocalHospital } from "react-icons/md";
import { TbChevronDown } from "react-icons/tb";
import { BsCheckCircleFill } from "react-icons/bs";
import { useDepartments, useDoctorSearch } from "../Hooks/useDoctorSearch";
import { apiErrorMessage } from "../../utils/dhakaDate";
import DoctorCard from "../Card/DoctorCard";
import { EmptyState } from "../UI";
import SymptomHelper from "../Symptoms/SymptomHelper";
import useT from "../../i18n/useT";

const SORT_OPTIONS = [
  { value: "name_asc", label: "Relevance / Name (A–Z)" },
  { value: "fee_asc", label: "Fee: low to high" },
  { value: "fee_desc", label: "Fee: high to low" },
  { value: "experience_desc", label: "Experience: most first" },
  { value: "rating_desc", label: "Top rated" },
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sanitise every URL-read value so a hand-edited or legacy link won't cause a 400.
const cleanParams = (params) => {
  const rawDept = params.get("departmentId") || "";
  const rawSort = params.get("sort") || "";
  const rawPage = Number(params.get("page"));
  return {
    q: (params.get("q") || "").trim().slice(0, 100),
    departmentId: UUID_RE.test(rawDept) ? rawDept : "",
    sort: SORT_OPTIONS.some((o) => o.value === rawSort) ? rawSort : "name_asc",
    page: Number.isFinite(rawPage) ? Math.min(10000, Math.max(1, Math.floor(rawPage))) : 1,
  };
};

const Banner = () => {
  const { t } = useT();
  // Search state lives in the URL so it can be shared, reloaded and survives back/forward.
  const [searchParams, setSearchParams] = useSearchParams();
  const { q: urlQuery, departmentId, sort, page } = cleanParams(searchParams);

  // react-router's setSearchParams(fn) is not a queued updater: it closes over the searchParams of the
  // render that created it. Keep the latest params in a ref so debounced updates don't clobber newer filters.
  const paramsRef = useRef(searchParams);
  paramsRef.current = searchParams;

  const [query, setQuery] = useState(urlQuery);
  const [submitted, setSubmitted] = useState(false);
  const [specOpen, setSpecOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState("");
  const specRef = useRef(null);

  const { data: departments = [], isError: deptError } = useDepartments();
  const { data: doctorStats } = useDoctorSearch({ pageSize: 1 });
  const verifiedDoctorCount = doctorStats?.total;
  const selectedDept = departments.find((d) => d.id === departmentId) || null;
  const selectedSpecialty = selectedDept?.name || null;

  const hasSearch = Boolean(urlQuery || departmentId || submitted);

  const {
    isPending,
    isPlaceholderData,
    isError,
    error,
    refetch,
    data,
  } = useDoctorSearch(
    { q: urlQuery, departmentId, sort, page, pageSize: 12 },
    hasSearch,
  );
  const results = data?.items || [];
  const total = data?.total || 0;
  const pageSize = data?.pageSize || 12;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // Merge a patch into the URL params; any filter change goes back to page 1.
  const updateParams = (patch, { keepPage = false } = {}) => {
    const next = new URLSearchParams(paramsRef.current);
    // Drop legacy filter params if present when updating a search.
    next.delete("availableOn");
    next.delete("maxFee");
    next.delete("minExperience");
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
    setSubmitted(true);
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

  const chooseSpecialty = (dept) => {
    setSpecOpen(false);
    setFilterQuery("");
    updateParams({ departmentId: dept.id, q: query.trim() });
  };

  const clearSpecialty = (e) => {
    e.stopPropagation();
    updateParams({ departmentId: "" });
  };

  const clearAll = () => {
    setSubmitted(false);
    setQuery("");
    paramsRef.current = new URLSearchParams();
    setSearchParams({}, { replace: true });
  };

  const renderDoctorStats = () => {
    const count = verifiedDoctorCount;
    const depts = departments.length;
    if (depts === 0) {
      return count === 1
        ? t("{count} verified doctor", { count })
        : t("{count} verified doctors", { count });
    }
    if (count === 1) {
      return depts === 1
        ? t("{count} verified doctor across {depts} department", { count, depts })
        : t("{count} verified doctor across {depts} departments", { count, depts });
    }
    return depts === 1
      ? t("{count} verified doctors across {depts} department", { count, depts })
      : t("{count} verified doctors across {depts} departments", { count, depts });
  };

  return (
    <div className="w-full">
      {/* Hero */}
      <section className="relative rounded-[14px] bg-navy min-h-[340px] sm:min-h-[380px] flex flex-col justify-center shadow-[0_8px_28px_rgb(16_42_46/0.14)]">
        <img
          src={banner}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full rounded-[14px] object-cover opacity-25"
        />
        <div className="absolute inset-0 rounded-[14px] bg-navy/85" aria-hidden="true" />

        <div className="relative z-10 flex flex-col justify-center px-5 py-10 sm:px-10 md:px-14 gap-7">
          <div className="max-w-2xl">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-white leading-[1.12] tracking-[-0.025em]">
              {t("Find the right doctor,")}
              <br />
              {t("right away")}
            </h1>
            <p className="text-white/85 mt-3 text-base sm:text-[17px] leading-relaxed">
              {t("Search verified specialists across all hospital departments and book your serial online.")}
            </p>
            {verifiedDoctorCount != null && (
              <p className="text-white/80 mt-2.5 text-sm font-medium tabular-nums">
                {renderDoctorStats()}
              </p>
            )}
          </div>

          <div className="max-w-3xl w-full">
            <div className="relative" ref={specRef}>
              <form
                onSubmit={handleSearch}
                className="flex flex-col sm:flex-row sm:items-center bg-white rounded-[14px] p-2 gap-2 shadow-[0_8px_24px_rgb(10_26_30/0.2)]"
              >
                <button
                  type="button"
                  onClick={() => setSpecOpen((o) => !o)}
                  disabled={deptError}
                  title={deptError ? t("Couldn't load departments") : undefined}
                  aria-expanded={specOpen}
                  aria-haspopup="listbox"
                  className={`min-h-[44px] flex items-center justify-between sm:justify-start gap-2.5 rounded-[10px] px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer shrink-0 border ${
                    selectedSpecialty
                      ? "bg-brand text-white border-brand hover:bg-brand-strong"
                      : "bg-[#eaf4f3] text-ink border-transparent hover:bg-[#dceeed]"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <MdOutlineLocalHospital className="text-base shrink-0" aria-hidden="true" />
                    {selectedSpecialty ? (
                      <span className="max-w-[160px] truncate">{selectedSpecialty}</span>
                    ) : (
                      <span>{deptError ? t("Departments unavailable") : t("All specialties")}</span>
                    )}
                  </span>
                  {selectedSpecialty ? (
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={t("Clear specialty")}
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
                  ) : (
                    <TbChevronDown
                      className={`text-base transition-transform duration-200 ${specOpen ? "rotate-180" : ""}`}
                      aria-hidden="true"
                    />
                  )}
                </button>

                <div className="hidden sm:block w-px h-7 bg-line shrink-0" aria-hidden="true" />

                <input
                  type="text"
                  aria-label={t("Search by doctor name")}
                  placeholder={t("Search by doctor name…")}
                  maxLength={100}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="flex-1 min-h-[44px] bg-transparent outline-none text-[15px] text-ink placeholder:text-muted px-3 py-2 min-w-0"
                />

                {hasSearch && isPending && (
                  <span
                    className="loading loading-spinner loading-sm text-brand shrink-0 self-center"
                    role="status"
                    aria-label={t("Searching")}
                  />
                )}

                <button
                  type="submit"
                  className="app-action shrink-0 w-full sm:w-auto px-6"
                >
                  <FiSearch className="text-base" aria-hidden="true" />
                  {t("Search")}
                </button>
              </form>

              {specOpen && (
                <div className="absolute top-[calc(100%+8px)] left-0 w-full sm:w-80 bg-white rounded-[14px] border border-line shadow-[0_8px_24px_rgb(16_42_46/0.14)] z-50 overflow-hidden">
                  <div className="p-2.5 border-b border-line">
                    <input
                      type="text"
                      aria-label={t("Filter specialties")}
                      placeholder={t("Filter specialties…")}
                      value={filterQuery}
                      onChange={(e) => setFilterQuery(e.target.value)}
                      autoFocus
                      className="app-input min-h-[40px] py-1.5 text-sm"
                    />
                  </div>
                  <ul role="listbox" className="max-h-60 overflow-y-auto py-1.5 px-1.5 space-y-0.5">
                    {filtered.length === 0 && (
                      <li className="text-center text-muted text-sm py-4">
                        {t("No specialty found")}
                      </li>
                    )}
                    {filtered.map((dept) => (
                      <li
                        key={dept.id}
                        role="option"
                        aria-selected={departmentId === dept.id}
                        onClick={() => chooseSpecialty(dept)}
                        className={`flex items-center gap-2.5 min-h-[44px] px-3 py-2 rounded-[10px] cursor-pointer text-sm font-medium transition-colors ${
                          departmentId === dept.id
                            ? "bg-brand-soft text-brand-strong font-semibold"
                            : "text-ink hover:bg-canvas"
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

            <SymptomHelper onPickDepartment={chooseSpecialty} />
          </div>
        </div>
      </section>

      {/* Browse by specialty (shown before a search is active) */}
      {!hasSearch && departments.length > 0 && (
        <section className="mt-8 sm:mt-10 space-y-4" aria-labelledby="browse-specialty-heading">
          <div>
            <h2 id="browse-specialty-heading" className="app-section-title">
              {t("Browse by specialty")}
            </h2>
            <p className="text-[15px] text-muted mt-1">
              {t("Select a department to view verified specialists.")}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {departments.map((dept) => (
              <button
                key={dept.id}
                type="button"
                onClick={() => chooseSpecialty(dept)}
                className="app-surface min-h-[68px] p-4 flex items-center justify-between gap-3 text-left transition-all hover:border-brand/50 hover:-translate-y-0.5 cursor-pointer"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="app-icon-chip" aria-hidden="true">
                    <MdOutlineLocalHospital className="w-[18px] h-[18px]" />
                  </span>
                  <span className="text-[15px] font-semibold text-ink truncate">
                    {dept.name}
                  </span>
                </span>
                <HiChevronRight className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Search Results */}
      {hasSearch && (
        <section className="mt-8 sm:mt-10" aria-label={t("Search results")}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <h2 className="app-section-title tabular-nums">
              {isPending || isPlaceholderData
                ? t("Searching…")
                : total === 1
                  ? t("{n} doctor found", { n: total })
                  : t("{n} doctors found", { n: total })}
            </h2>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="banner-sort" className="text-sm font-medium text-muted whitespace-nowrap">
                  {t("Sort by:")}
                </label>
                <select
                  id="banner-sort"
                  value={sort}
                  onChange={(e) => updateParams({ sort: e.target.value })}
                  className="app-select w-auto min-w-[200px] text-sm font-medium"
                >
                  {SORT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {t(o.label)}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={clearAll}
                className="app-action app-action-secondary app-action-sm"
              >
                <IoClose aria-hidden="true" /> {t("Clear results")}
              </button>
            </div>
          </div>

          {isError && (
            <div className="app-notice app-notice-danger flex flex-wrap items-center justify-between gap-3" role="alert">
              <span>{apiErrorMessage(error)}</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="app-action app-action-secondary app-action-sm" onClick={() => refetch()}>
                  {t("Try again")}
                </button>
                <button type="button" className="app-action app-action-secondary app-action-sm" onClick={clearAll}>
                  {t("Clear filters")}
                </button>
              </div>
            </div>
          )}

          {isPending && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="app-surface p-5 sm:p-6 space-y-5">
                  <div className="flex gap-4">
                    <div className="w-[68px] h-[68px] rounded-[12px] bg-[#e9efed] shrink-0" />
                    <div className="flex-1 space-y-2 pt-1">
                      <div className="h-4 bg-[#e9efed] rounded w-3/4" />
                      <div className="h-3.5 bg-[#e9efed] rounded w-1/2" />
                      <div className="h-3 bg-[#e9efed] rounded w-2/3" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="h-14 rounded-[12px] bg-[#e9efed]" />
                    <div className="h-14 rounded-[12px] bg-[#e9efed]" />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-line">
                    <div className="h-11 bg-[#e9efed] rounded-[10px]" />
                    <div className="h-11 bg-[#e9efed] rounded-[10px]" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!isPending && !isError && results.length === 0 && (
            <EmptyState
              title={t("No doctors found")}
              description={t("Try a different name or specialty")}
              action={
                <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                  {total > 0 && page > 1 && (
                    <button
                      type="button"
                      onClick={() => updateParams({ page: "" }, { keepPage: true })}
                      className="app-action app-action-sm"
                    >
                      {t("Back to page 1")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={clearAll}
                    className="app-action app-action-secondary app-action-sm"
                  >
                    {t("Clear search")}
                  </button>
                </div>
              }
            />
          )}

          {!isPending && !isError && results.length > 0 && (
            <div
              className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 transition-opacity ${isPlaceholderData ? "opacity-50 pointer-events-none" : ""}`}
              aria-busy={isPlaceholderData}
            >
              {results.map((doctor) => (
                <DoctorCard key={doctor.id} doctor={doctor} />
              ))}
            </div>
          )}

          {!isError && total > pageSize && (
            <div className="flex items-center justify-center gap-3 mt-8">
              <button
                type="button"
                className="app-action app-action-secondary app-action-sm"
                disabled={page <= 1}
                onClick={() => updateParams({ page: page - 1 }, { keepPage: true })}
              >
                {t("Previous")}
              </button>
              <span className="text-sm font-medium text-muted tabular-nums">
                {t("Page {page} of {totalPages}", { page, totalPages })}
              </span>
              <button
                type="button"
                className="app-action app-action-secondary app-action-sm"
                disabled={page >= totalPages}
                onClick={() => updateParams({ page: page + 1 }, { keepPage: true })}
              >
                {t("Next")}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default Banner;
