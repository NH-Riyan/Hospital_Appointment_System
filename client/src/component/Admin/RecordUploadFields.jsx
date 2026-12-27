import { useId, useState } from "react";
import { HiOutlineArrowUpTray, HiOutlineDocumentText } from "react-icons/hi2";
import { dhakaToday } from "../../utils/dhakaDate";
import {
  ACCEPT_ATTR,
  CATEGORIES,
  formatSize,
  validateRecordFile,
} from "../../utils/records";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateRecordForm({ category, title, testDate, file, requireCategory = true }) {
  if (requireCategory || category) {
    if (!CATEGORIES.some(([value]) => value === category)) {
      return "Select a valid category.";
    }
  }
  const trimmedTitle = String(title || "").trim();
  if (!trimmedTitle) {
    return "Enter a title for this report.";
  }
  if (trimmedTitle.length > 120) {
    return "Title must be 120 characters or fewer.";
  }
  if (testDate) {
    if (!DATE_RE.test(testDate)) {
      return "Test date must be YYYY-MM-DD.";
    }
    if (testDate > dhakaToday()) {
      return "Test date cannot be in the future.";
    }
  }
  const fileProblem = validateRecordFile(file);
  if (fileProblem) {
    return fileProblem;
  }
  return "";
}

export function buildRecordFormData({ category, title, testDate, file, patientId }) {
  const form = new FormData();
  if (patientId) form.append("patientId", patientId);
  if (category) form.append("category", category);
  form.append("title", title.trim());
  if (testDate) form.append("testDate", testDate);
  form.append("file", file);
  return form;
}

const RecordUploadFields = ({
  category,
  onCategoryChange,
  categorySlot = null,
  title,
  onTitleChange,
  testDate,
  onTestDateChange,
  file,
  onFileChange,
  fileInputRef,
  disabled = false,
}) => {
  const today = dhakaToday();
  const baseId = useId();
  const categoryId = `${baseId}-category`;
  const titleId = `${baseId}-title`;
  const testDateId = `${baseId}-test-date`;
  const fileId = `${baseId}-file`;
  const fileHintId = `${baseId}-file-hint`;
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState("");
  const fileErrorId = `${baseId}-file-error`;

  const clearFile = () => {
    setFileError("");
    onFileChange(null);
    if (fileInputRef?.current) fileInputRef.current.value = "";
  };

  // Check type and size as soon as a file is picked or dropped (dropping skips the input's accept list).
  const takeFile = (picked) => {
    if (!picked) return;
    const problem = validateRecordFile(picked);
    if (problem) {
      setFileError(problem);
      if (fileInputRef?.current) fileInputRef.current.value = "";
      return;
    }
    setFileError("");
    onFileChange(picked);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    takeFile(e.dataTransfer?.files?.[0]);
  };

  const dateField = (
    <div className="app-field">
      <label htmlFor={testDateId} className="app-label">
        Test date (optional)
      </label>
      <input
        id={testDateId}
        type="date"
        max={today}
        className="app-input"
        value={testDate}
        disabled={disabled}
        onChange={(e) => onTestDateChange(e.target.value)}
      />
    </div>
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {categorySlot ? (
        <div className="sm:col-span-2">{categorySlot}</div>
      ) : (
        <>
          <div className="app-field">
            <label htmlFor={categoryId} className="app-label">
              Category
            </label>
            <select
              id={categoryId}
              className="app-input app-select"
              value={category}
              disabled={disabled}
              onChange={(e) => onCategoryChange(e.target.value)}
            >
              {CATEGORIES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {dateField}
        </>
      )}

      <div className="app-field sm:col-span-2">
        <label htmlFor={titleId} className="app-label">
          Title
        </label>
        <input
          id={titleId}
          type="text"
          maxLength={120}
          className="app-input"
          placeholder="e.g. Complete Blood Count report"
          value={title}
          disabled={disabled}
          onChange={(e) => onTitleChange(e.target.value)}
        />
      </div>

      {categorySlot && dateField}

      <div className="app-field sm:col-span-2">
        <span className="app-label">Report file</span>
        {file ? (
          <div className="flex items-center gap-3 rounded-2xl border border-[rgb(20_125_120/0.25)] bg-brand-soft px-4 py-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface text-brand" aria-hidden="true">
              <HiOutlineDocumentText className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">{file.name}</span>
              <span className="text-[13px] text-muted">{formatSize(file.size)}</span>
            </span>
            <button
              type="button"
              onClick={clearFile}
              disabled={disabled}
              className="app-action app-action-secondary app-action-sm"
            >
              Remove
            </button>
          </div>
        ) : (
          <label
            htmlFor={fileId}
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed px-5 py-7 text-center transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${
              disabled
                ? "cursor-not-allowed border-line bg-[#f7faf9] opacity-70"
                : dragging
                  ? "cursor-pointer border-brand bg-brand-soft"
                  : "cursor-pointer border-line bg-[#f7faf9] hover:border-brand/50"
            }`}
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-surface text-brand shadow-[var(--card-shadow)]" aria-hidden="true">
              <HiOutlineArrowUpTray className="h-5 w-5" />
            </span>
            <span className="mt-1 text-sm font-semibold text-ink">
              {dragging ? "Drop the file here" : "Choose a file or drag it here"}
            </span>
            <span id={fileHintId} className="text-[13px] text-muted">
              PDF, JPEG or PNG, up to 4 MB
            </span>
            <input
              id={fileId}
              ref={fileInputRef}
              type="file"
              accept={ACCEPT_ATTR}
              className="sr-only"
              aria-describedby={fileError ? `${fileHintId} ${fileErrorId}` : fileHintId}
              aria-invalid={fileError ? true : undefined}
              disabled={disabled}
              onChange={(e) => takeFile(e.target.files?.[0] || null)}
            />
          </label>
        )}
        {fileError && !file && (
          <p id={fileErrorId} role="alert" className="text-[13px] font-medium text-danger">
            {fileError}
          </p>
        )}
      </div>
    </div>
  );
};

export default RecordUploadFields;
