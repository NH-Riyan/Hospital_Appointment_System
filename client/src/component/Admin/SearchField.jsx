/* eslint-disable react/prop-types */
import { useId } from "react";
import { HiOutlineMagnifyingGlass, HiOutlineXMark } from "react-icons/hi2";

/**
 * Search input with leading search icon and a 44px clear button when non-empty.
 */
const SearchField = ({
  id: providedId,
  label,
  hideLabel = false,
  value,
  onChange,
  onClear,
  placeholder = "Search…",
  maxLength,
  disabled = false,
  className = "",
}) => {
  const generatedId = useId();
  const inputId = providedId || generatedId;

  const handleClear = () => {
    if (onClear) onClear();
    else onChange("");
  };

  return (
    <div className={`app-field ${className}`}>
      {label && (
        <label htmlFor={inputId} className={hideLabel ? "sr-only" : "app-label"}>
          {label}
        </label>
      )}
      <div className="relative">
        <HiOutlineMagnifyingGlass
          className="w-[18px] h-[18px] text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          id={inputId}
          type="text"
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="app-input app-input-search"
        />
        {value && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear search"
            className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 inline-flex items-center justify-center rounded-[10px] text-muted hover:text-ink transition-colors cursor-pointer"
          >
            <HiOutlineXMark className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};

export default SearchField;
