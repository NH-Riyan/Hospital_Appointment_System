/* eslint-disable react/prop-types */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { HiOutlineChevronDown, HiOutlineXMark } from "react-icons/hi2";

export const DEGREE_OPTIONS = [
  "MBBS",
  "BDS",
  "MD",
  "MS",
  "FCPS",
  "MCPS",
  "MRCP (UK)",
  "FRCS",
  "FRCP",
  "MPH",
  "PhD",
  "DDV",
  "DCH",
  "DGO",
  "DMRD",
  "DA",
  "DO (Ophthalmology)",
  "D-Card",
  "D-Ortho",
  "DLO",
  "DTCD",
  "DPM",
  "BCS (Health)",
  "MPhil",
  "MSc",
];

const MAX_DEGREES_LENGTH = 500;
const MAX_CUSTOM_LENGTH = 40;

export function parseDegrees(raw) {
  if (!raw || typeof raw !== "string") return [];
  const seen = new Set();
  const list = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(trimmed);
  }
  return list;
}

const DegreeSelect = ({ id, value = "", onChange, disabled = false, invalid = false }) => {
  const popoverId = useId();
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const filterRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [filterText, setFilterText] = useState("");
  const [customText, setCustomText] = useState("");
  const [popoverError, setPopoverError] = useState("");

  const selected = useMemo(() => parseDegrees(value), [value]);
  const selectedLower = useMemo(
    () => new Set(selected.map((d) => d.toLowerCase())),
    [selected],
  );

  const allOptions = useMemo(() => {
    const knownLower = new Set(DEGREE_OPTIONS.map((d) => d.toLowerCase()));
    const customSelected = selected.filter((d) => !knownLower.has(d.toLowerCase()));
    return [...DEGREE_OPTIONS, ...customSelected];
  }, [selected]);

  const filteredOptions = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return allOptions;
    return allOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [allOptions, filterText]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      filterRef.current?.focus();
    } else {
      setFilterText("");
      setPopoverError("");
    }
  }, [open]);

  const commitList = (nextList) => {
    const joined = nextList.join(", ");
    if (joined.length > MAX_DEGREES_LENGTH) {
      setPopoverError(`Total degrees must be ${MAX_DEGREES_LENGTH} characters or fewer.`);
      return false;
    }
    setPopoverError("");
    onChange(joined);
    return true;
  };

  const toggleOption = (opt) => {
    if (disabled) return;
    const key = opt.toLowerCase();
    if (selectedLower.has(key)) {
      commitList(selected.filter((d) => d.toLowerCase() !== key));
    } else {
      commitList([...selected, opt]);
    }
  };

  const removeDegree = (deg) => {
    if (disabled) return;
    const key = deg.toLowerCase();
    commitList(selected.filter((d) => d.toLowerCase() !== key));
  };

  const handleAddCustom = () => {
    if (disabled) return;
    const trimmed = customText.trim();
    if (!trimmed) {
      setPopoverError("Enter a degree name to add.");
      return;
    }
    if (trimmed.includes(",")) {
      setPopoverError("Commas are not allowed in a degree name.");
      return;
    }
    if (trimmed.length > MAX_CUSTOM_LENGTH) {
      setPopoverError(`Custom degree must be ${MAX_CUSTOM_LENGTH} characters or fewer.`);
      return;
    }
    const key = trimmed.toLowerCase();
    if (selectedLower.has(key)) {
      setCustomText("");
      setPopoverError("");
      return;
    }
    const canonical = DEGREE_OPTIONS.find((opt) => opt.toLowerCase() === key) || trimmed;
    if (commitList([...selected, canonical])) {
      setCustomText("");
    }
  };

  const handleTriggerKeyDown = (e) => {
    if (disabled) return;
    if (e.key === "ArrowDown" && !open) {
      e.preventDefault();
      setOpen(true);
    }
  };

  const handleBlur = (e) => {
    if (open && e.relatedTarget && containerRef.current && !containerRef.current.contains(e.relatedTarget)) {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative" onBlur={handleBlur}>
      <div
        className={`app-input relative flex items-center justify-between gap-2 min-h-[44px] h-auto py-1.5 px-3 focus-within:border-[#147d78] focus-within:shadow-[0_0_0_3px_rgb(20_125_120/16%)] ${
          invalid ? "border-[#a33d3d]" : ""
        } ${disabled ? "bg-[#eef2f1] text-[#6b7f84] cursor-not-allowed" : "cursor-pointer"}`}
      >
        <button
          ref={triggerRef}
          id={id}
          type="button"
          disabled={disabled}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={popoverId}
          aria-invalid={invalid ? "true" : undefined}
          aria-label={selected.length > 0 ? `Degrees: ${selected.join(", ")}` : "Select degrees"}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          onKeyDown={handleTriggerKeyDown}
          className="absolute inset-0 w-full h-full rounded-[10px] bg-transparent border-0 cursor-pointer disabled:cursor-not-allowed"
        />

        <div className="relative z-10 flex flex-wrap items-center gap-1.5 flex-1 min-w-0 pointer-events-none">
          {selected.length === 0 ? (
            <span className="text-[#6e8388]">Select degrees</span>
          ) : (
            selected.map((deg) => (
              <span
                key={deg}
                className="pointer-events-auto inline-flex items-center gap-1 rounded-[8px] bg-brand-soft text-ink border border-[rgb(20_125_120/0.2)] px-2.5 py-0.5 text-xs font-semibold"
              >
                <span>{deg}</span>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Remove ${deg}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeDegree(deg);
                  }}
                  className="inline-flex items-center justify-center rounded-[6px] text-muted hover:text-danger hover:bg-surface p-1 cursor-pointer disabled:cursor-not-allowed"
                >
                  <HiOutlineXMark className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </span>
            ))
          )}
        </div>

        <HiOutlineChevronDown
          className={`relative z-10 w-4 h-4 text-muted shrink-0 pointer-events-none transition-transform ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </div>

      {open && !disabled && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Select degrees"
          className="absolute left-0 right-0 z-30 mt-1.5 rounded-[14px] border border-line bg-surface shadow-[0_4px_16px_rgb(16_42_46/0.1)] p-3 space-y-2.5"
        >
          <div>
            <input
              ref={filterRef}
              type="text"
              className="app-input min-h-[44px] py-2 text-sm"
              placeholder="Filter degrees…"
              aria-label="Filter degrees"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
            />
          </div>

          <div
            role="group"
            aria-label="Available degrees"
            className="max-h-52 overflow-y-auto divide-y divide-line/50 border border-line rounded-[10px] bg-canvas/40"
          >
            {filteredOptions.length === 0 ? (
              <p className="px-3 py-3 text-xs text-muted">No matching degrees.</p>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selectedLower.has(opt.toLowerCase());
                return (
                  <label
                    key={opt}
                    className="flex items-center gap-2.5 min-h-[44px] px-3 py-2 text-sm text-ink hover:bg-surface cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleOption(opt)}
                      className="app-checkbox"
                    />
                    <span className="font-medium">{opt}</span>
                  </label>
                );
              })
            )}
          </div>

          <div className="border-t border-line pt-2.5 space-y-1.5">
            <label htmlFor={`${popoverId}-custom`} className="block text-xs font-medium text-muted">
              Add other degree
            </label>
            <div className="flex items-center gap-2">
              <input
                id={`${popoverId}-custom`}
                type="text"
                maxLength={MAX_CUSTOM_LENGTH}
                className="app-input min-h-[44px] py-2 text-sm"
                placeholder="e.g. FACS (max 40 chars)"
                value={customText}
                onChange={(e) => {
                  setCustomText(e.target.value);
                  if (popoverError) setPopoverError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    handleAddCustom();
                  }
                }}
              />
              <button
                type="button"
                onClick={handleAddCustom}
                className="app-action app-action-secondary app-action-sm shrink-0"
              >
                Add
              </button>
            </div>
            {popoverError && (
              <p role="alert" className="app-error-text">
                {popoverError}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default DegreeSelect;
