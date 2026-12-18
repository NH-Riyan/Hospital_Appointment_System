import React, { useState, useRef, useEffect } from "react";
import banner from "../../assets/banner.jpg";
import { useSearchParams } from "react-router";
import { FiSearch } from "react-icons/fi";
import { IoClose } from "react-icons/io5";
import { MdOutlineLocalHospital } from "react-icons/md";
import { RiHeartPulseLine } from "react-icons/ri";
import { TbChevronDown } from "react-icons/tb";
import { BsCheckCircleFill } from "react-icons/bs";
import { useDepartments, useDoctorSearch } from "../Hooks/useDoctorSearch";
import { addDays, apiErrorMessage, dhakaToday, formatDateLabel } from "../../utils/dhakaDate";
import DoctorCard from "../Card/DoctorCard";

// Decorative emoji per department name; unknown departments get a default.
const deptEmoji = {
  Cardiology: "❤️",
  Neurology: "🧠",
  Dermatology: "🩺",
  Orthopedics: "🦴",
  Pediatrics: "👶",
  "General Medicine": "💊",
  "Gynecology & Obstetrics": "🌸",
  Psychiatry: "🧘",
  Radiology: "🔬",
  Oncology: "🎗️",
  Gastroenterology: "🫁",
  Endocrinology: "⚗️",
  Urology: "💧",
  Nephrology: "🫘",
  Pulmonology: "💨",
  Ophthalmology: "👁️",
  "ENT (Otolaryngology)": "👂",
  Anesthesiology: "💉",
  "Plastic Surgery": "✂️",
  Physiotherapy: "🏃",
};
const emojiFor = (name) => deptEmoji[name] || "🏥";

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

  const selectedObj = { emoji: selectedSpecialty ? emojiFor(selectedSpecialty) : "" };

  return (
    <div className="w-11/12 mx-auto pb-20 mb-10">
      {/* ── Hero (unchanged) ── */}
      <div className="relative rounded-3xl shadow-2xl">
        <img
          src={banner}
          alt="Hospital Banner"
          className="w-full h-[440px] rounded-2xl object-cover"
        />
        <div className="absolute inset-0 rounded-xl bg-gradient-to-r from-blue-950/80 via-blue-900/55 to-transparent" />

        <div className="absolute inset-0 flex flex-col justify-center px-10 md:px-16 gap-4">
          <div className="badge badge-outline text-white border-white/30 bg-white/10 backdrop-blur-sm gap-2 py-3 px-4 text-xs font-semibold tracking-widest uppercase w-fit">
            <RiHeartPulseLine className="text-sky-400 text-sm" />
            Trusted Healthcare Platform
          </div>

          <div>
            <h1 className="text-4xl md:text-5xl font-extrabold text-white leading-tight tracking-tight">
              Find the Right <span className="text-sky-400">Doctor,</span>
            </h1>
            <h1 className="text-4xl md:text-5xl font-extrabold text-white leading-tight tracking-tight">
              Right Away
            </h1>
            <p className="text-white/60 mt-2 text-sm font-medium">
              Search from our verified specialists across all departments
            </p>
          </div>

          <div className="relative max-w-2xl" ref={specRef}>
            <form
              onSubmit={handleSearch}
              className="flex items-center bg-white/95 backdrop-blur-md rounded-2xl shadow-xl shadow-black/25 p-1.5 gap-2"
            >
              <button
                type="button"
                onClick={() => setSpecOpen((o) => !o)}
                disabled={deptError}
                title={deptError ? "Couldn't load departments" : undefined}
                className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold
                  transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0
                  ${
                    selectedSpecialty
                      ? "bg-blue-600 text-white hover:bg-blue-700"
                      : "bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100"
                  }`}
              >
                <MdOutlineLocalHospital className="text-base shrink-0" />
                {selectedSpecialty ? (
                  <>
                    <span className="text-sm">{selectedObj?.emoji}</span>
                    <span className="max-w-[90px] truncate">
                      {selectedSpecialty}
                    </span>
                    <span
                      onClick={clearSpecialty}
                      className="ml-1 hover:opacity-70 transition-opacity"
                    >
                      <IoClose className="text-base" />
                    </span>
                  </>
                ) : (
                  <>
                    <span>{deptError ? "Couldn't load departments" : "Specialty"}</span>
                    <TbChevronDown
                      className={`text-base transition-transform duration-200 ${specOpen ? "rotate-180" : ""}`}
                    />
                  </>
                )}
              </button>

              <div className="w-px h-7 bg-gray-200 shrink-0" />

              <input
                type="text"
                placeholder="Search by doctor name…"
                maxLength={100}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="flex-1 bg-transparent outline-none text-sm text-gray-700 placeholder-gray-400 px-2 py-2 min-w-0"
              />

             {hasSearch && isPending && (
  <div className="absolute right-32 flex items-center">
    <span className="loading loading-infinity loading-md text-sky-500"></span>
  </div>
)}

              <button
                type="submit"
                className="btn btn-primary rounded-xl gap-2 text-sm px-5 shrink-0 border-0 bg-blue-600 hover:bg-blue-700 text-white"
              >
                <FiSearch className="text-base" />
                Search
              </button>
            </form>

            {specOpen && (
              <div className="absolute top-[calc(100%+10px)] left-0 w-72 bg-white rounded-2xl shadow-2xl border border-gray-100 z-50 overflow-hidden">
                <div className="p-3 border-b border-gray-100">
                  <input
                    type="text"
                    placeholder="Filter specialties…"
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    autoFocus
                    className="input input-sm input-bordered w-full rounded-xl text-sm focus:outline-blue-400"
                  />
                </div>
                <ul className="max-h-56 overflow-y-auto py-2 px-2">
                  {filtered.length === 0 && (
                    <li className="text-center text-gray-400 text-sm py-4">
                      No specialty found
                    </li>
                  )}
                  {filtered.map((dept) => (
                    <li
                      key={dept.id}
                      onClick={() => chooseSpecialty(dept)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer text-sm font-medium
                        transition-colors duration-150
                        ${departmentId === dept.id ? "bg-blue-50 text-blue-700" : "text-gray-700 hover:bg-gray-50"}`}
                    >
                      <span className="text-base w-5 text-center">{emojiFor(dept.name)}</span>
                      <span className="flex-1">{dept.name}</span>
                      {departmentId === dept.id && (
                        <BsCheckCircleFill className="text-blue-500 text-sm" />
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 mt-1">
            {quickDepartments.map((dept) => {
              const isActive = departmentId === dept.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => handleQuickTag(dept)}
                  className={`badge gap-1.5 py-3 px-3 text-xs font-semibold cursor-pointer border transition-all duration-200
                    ${
                      isActive
                        ? "bg-sky-400 border-sky-400 text-blue-950"
                        : "bg-white/10 backdrop-blur-sm border-white/25 text-white hover:bg-white/20"
                    }`}
                >
                  {emojiFor(dept.name)} {dept.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Filters ── */}
      <div className="mt-6 bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-wrap items-end gap-x-6 gap-y-4">
        <div>
          <span className="block text-xs font-semibold text-gray-500 mb-1.5">Available on</span>
          <div className="flex flex-wrap items-center gap-2">
            {[
              { label: "Today", value: today },
              { label: "Tomorrow", value: tomorrow },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => updateParams({ availableOn: availableOn === chip.value ? "" : chip.value })}
                className={`badge gap-1.5 py-3.5 px-3 text-xs font-semibold cursor-pointer border transition-all duration-200 ${
                  availableOn === chip.value
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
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
              className="input input-sm input-bordered rounded-xl text-xs"
            />
            {availableOn && (
              <span className="text-xs text-gray-500">{formatDateLabel(availableOn)}</span>
            )}
          </div>
        </div>

        <label className="block">
          <span className="block text-xs font-semibold text-gray-500 mb-1.5">Max fee (৳)</span>
          <input
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            placeholder="Any"
            value={maxFee}
            onChange={(e) => updateParams({ maxFee: cleanInt(e.target.value) })}
            className="input input-sm input-bordered rounded-xl text-sm w-28"
          />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-gray-500 mb-1.5">Min experience (yrs)</span>
          <input
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            placeholder="Any"
            value={minExperience}
            onChange={(e) => updateParams({ minExperience: cleanInt(e.target.value) })}
            className="input input-sm input-bordered rounded-xl text-sm w-28"
          />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-gray-500 mb-1.5">Sort by</span>
          <select
            value={sort}
            onChange={(e) => updateParams({ sort: e.target.value })}
            className="select select-sm select-bordered rounded-xl text-sm"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* ── Search Results ── */}
      {hasSearch && (
        <div className="mt-8">
          {/* Header */}
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-gray-800">
                {isPending || isPlaceholderData
                  ? "Searching…"
                  : `${total} doctor${total !== 1 ? "s" : ""} found`}
              </h2>
    
            </div>
            <button
              onClick={clearAll}
              className="btn btn-ghost btn-sm gap-1 text-gray-500 hover:text-red-500"
            >
              <IoClose /> Clear results
            </button>
          </div>

          {/* Error */}
          {isError && (
            <div className="alert alert-error rounded-2xl" role="alert">
              <span>{apiErrorMessage(error)}</span>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => refetch()}>
                Try again
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={clearAll}>
                Clear filters
              </button>
            </div>
          )}

          {/* Skeleton loaders — match DoctorCard shape */}
          {isPending && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden animate-pulse"
                >
                  <div className="h-1.5 bg-gray-200 w-full" />
                  <div className="p-5 space-y-4">
                    <div className="flex gap-4">
                      <div className="w-[68px] h-[68px] rounded-2xl bg-gray-200 shrink-0" />
                      <div className="flex-1 space-y-2 pt-1">
                        <div className="h-4 bg-gray-200 rounded w-3/4" />
                        <div className="h-5 bg-gray-100 rounded-full w-2/4" />
                        <div className="h-4 bg-gray-100 rounded-full w-1/3" />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="h-3 bg-gray-100 rounded w-2/3" />
                      <div className="h-3 bg-gray-100 rounded w-1/2" />
                    </div>
                    <div className="h-px bg-gray-100" />
                    <div className="flex gap-2">
                      <div className="flex-1 h-8 bg-gray-100 rounded-xl" />
                      <div className="flex-1 h-8 bg-blue-100 rounded-xl" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* No results */}
          {!isPending && !isError && results.length === 0 && (
            <div className="text-center py-20 bg-white/80 backdrop-blur-xl rounded-3xl border border-gray-100 shadow-sm">
              <p className="text-5xl mb-4">🔍</p>
              <p className="font-bold text-gray-700 text-lg">
                No doctors found
              </p>
              <p className="text-sm text-gray-400 mt-1 mb-5">
                Try a different name, department or filter
              </p>
              {total > 0 && page > 1 && (
                <button
                  type="button"
                  onClick={() => updateParams({ page: "" }, { keepPage: true })}
                  className="btn btn-sm btn-primary rounded-xl mr-2"
                >
                  Back to page 1
                </button>
              )}
              <button
                onClick={clearAll}
                className="btn btn-sm btn-outline rounded-xl border-gray-300 text-gray-500"
              >
                Clear search
              </button>
            </div>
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
                className="btn btn-sm btn-outline rounded-xl"
                disabled={page <= 1}
                onClick={() => updateParams({ page: page - 1 }, { keepPage: true })}
              >
                Previous
              </button>
              <span className="text-sm text-gray-500">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-outline rounded-xl"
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