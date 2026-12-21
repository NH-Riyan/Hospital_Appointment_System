/* eslint-disable react/prop-types */
import { useId } from "react";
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

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {categorySlot ? (
        <div className="sm:col-span-2">{categorySlot}</div>
      ) : (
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
      )}

      <div className={`app-field ${categorySlot ? "sm:col-span-2" : ""}`}>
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

      <div className="app-field">
        <label htmlFor={fileId} className="app-label">
          Report file (PDF, JPEG, PNG &middot; max 10 MB)
        </label>
        <input
          id={fileId}
          ref={fileInputRef}
          type="file"
          accept={ACCEPT_ATTR}
          className="app-input"
          disabled={disabled}
          onChange={(e) => onFileChange(e.target.files?.[0] || null)}
        />
        {file && (
          <span className="text-xs text-brand font-medium">
            Selected: {file.name} ({formatSize(file.size)})
          </span>
        )}
      </div>
    </div>
  );
};

export default RecordUploadFields;
