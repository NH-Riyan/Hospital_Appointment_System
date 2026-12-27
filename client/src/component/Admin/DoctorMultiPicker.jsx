import { useId, useMemo, useState } from "react";
import { HiOutlineCheck, HiOutlineMagnifyingGlass, HiOutlineXMark } from "react-icons/hi2";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";

/**
 * Choose up to `max` doctors from a searchable list. Chosen doctors show as chips above the list;
 * once `max` are chosen, the rest of the list is locked until one is removed.
 */
const DoctorMultiPicker = ({ doctors = [], value = [], onChange, max = 3, loading = false, error = false, disabled = false }) => {
  const labelId = useId();
  const searchId = useId();
  const hintId = useId();
  const [query, setQuery] = useState("");

  const byId = useMemo(() => new Map(doctors.map((d) => [String(d.id), d])), [doctors]);
  const chosen = value.map((id) => byId.get(String(id))).filter(Boolean);
  const full = value.length >= max;
  const q = query.trim().toLowerCase();
  const shown = q
    ? doctors.filter((d) => `${d.name} ${d.specialty || ""} ${d.email || ""}`.toLowerCase().includes(q))
    : doctors;

  const toggle = (id) => {
    const key = String(id);
    if (value.map(String).includes(key)) onChange(value.filter((v) => String(v) !== key));
    else if (!full) onChange([...value, id]);
  };

  return (
    <div className="app-field" role="group" aria-labelledby={labelId} aria-describedby={hintId}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span id={labelId} className="app-label">
          Doctors
        </span>
        <span id={hintId} className={`text-[13px] tabular-nums ${full ? "font-semibold text-brand" : "text-muted"}`}>
          {value.length} of {max} chosen
        </span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {chosen.length > 0 && (
          <ul className="flex flex-wrap gap-2 border-b border-line bg-[#f7faf9] px-3 py-3" aria-label="Chosen doctors">
            {chosen.map((d) => (
              <li key={d.id}>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgb(20_125_120/0.25)] bg-brand-soft py-1 pl-3 pr-1 text-[13px] font-semibold text-brand-strong">
                  {doctorDisplayName(d.name)}
                  <button
                    type="button"
                    onClick={() => toggle(d.id)}
                    disabled={disabled}
                    aria-label={`Remove ${doctorDisplayName(d.name)}`}
                    className="grid h-6 w-6 place-items-center rounded-full text-brand hover:bg-white/70 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <HiOutlineXMark className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="relative border-b border-line">
          <label htmlFor={searchId} className="sr-only">
            Search doctors
          </label>
          <HiOutlineMagnifyingGlass
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            id={searchId}
            type="search"
            value={query}
            disabled={disabled}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or specialty"
            className="h-11 w-full bg-transparent pl-10 pr-3 text-sm text-ink outline-none placeholder:text-muted focus-visible:bg-[#f7faf9]"
          />
        </div>

        {loading ? (
          <p className="px-4 py-5 text-sm text-muted">Loading doctors…</p>
        ) : error ? (
          <p className="px-4 py-5 text-sm text-danger">Could not load doctors. Reload the page and try again.</p>
        ) : shown.length === 0 ? (
          <p className="px-4 py-5 text-sm text-muted">{q ? "No doctor matches this search." : "No approved doctors yet."}</p>
        ) : (
          <ul className="max-h-64 divide-y divide-line overflow-y-auto">
            {shown.map((d) => {
              const checked = value.map(String).includes(String(d.id));
              const locked = !checked && full;
              return (
                <li key={d.id}>
                  <label
                    className={`flex min-h-[52px] items-center gap-3 px-4 py-2.5 transition-colors ${
                      locked || disabled
                        ? "cursor-not-allowed opacity-50"
                        : checked
                          ? "cursor-pointer bg-brand-soft/60"
                          : "cursor-pointer hover:bg-[#f7faf9]"
                    } has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-brand`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      disabled={locked || disabled}
                      onChange={() => toggle(d.id)}
                    />
                    <span
                      className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${
                        checked ? "border-brand bg-brand text-white" : "border-[#b9c7c4] bg-surface"
                      }`}
                      aria-hidden="true"
                    >
                      {checked && <HiOutlineCheck className="h-3.5 w-3.5" />}
                    </span>
                    {d.photoUrl ? (
                      <img src={d.photoUrl} alt="" className="h-9 w-9 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-[13px] font-semibold text-brand"
                        aria-hidden="true"
                      >
                        {getInitials(d.name)}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{doctorDisplayName(d.name)}</span>
                      {d.specialty && <span className="block truncate text-[13px] text-muted">{d.specialty}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {full && <p className="text-[13px] text-muted">An assistant can work for up to {max} doctors.</p>}
    </div>
  );
};

export default DoctorMultiPicker;
