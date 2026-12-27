import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import {
  HiOutlineArrowLeft,
  HiOutlineBeaker,
  HiOutlineUser,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import RecordUploadFields, {
  buildRecordFormData,
  validateRecordForm,
} from "../../component/Admin/RecordUploadFields";
import { formatOrderDateSummary } from "../../component/Admin/adminTime";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { apiErrorMessage, formatTaka } from "../../utils/dhakaDate";
import {
  CATEGORIES,
  categoryLabel,
  deriveLabReportCategory,
  deriveLabReportTitle,
} from "../../utils/records";

const PAYMENT_REQUIRED_MESSAGE =
  "Take payment first. The report can be uploaded once the order is paid.";

const ReportSubmit = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const initializedOrderRef = useRef(null);
  const categorySelectId = useId();

  const [showCategorySelect, setShowCategorySelect] = useState(false);
  const [customCategory, setCustomCategory] = useState(null);
  const [title, setTitle] = useState("");
  const [testDate, setTestDate] = useState("");
  const [file, setFile] = useState(null);
  const [formError, setFormError] = useState("");

  const {
    data: order = null,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminLabOrder", id],
    enabled: Boolean(id),
    queryFn: async () => {
      try {
        return (await axiosSecure.get(`/admin/lab-orders/${id}`)).data;
      } catch (err) {
        if (err?.response?.status === 404) return null;
        throw err;
      }
    },
  });

  const { data: catalog = [], isLoading: catalogLoading } = useQuery({
    queryKey: ["labTests"],
    queryFn: async () => (await axiosSecure.get("/lab-tests")).data,
    staleTime: 5 * 60 * 1000,
  });

  const isPendingOrder = order?.status === "pending";
  const isPaidOrder = order?.status === "paid";

  // The server derives it from every lab test (disabled ones too), as the upload will; the
  // local catalog is only a fallback for an older server.
  const derivedCategory = useMemo(
    () => order?.derivedCategory || deriveLabReportCategory(order?.tests, catalog),
    [order?.derivedCategory, order?.tests, catalog],
  );

  useEffect(() => {
    if (!order || initializedOrderRef.current === order.id) return;
    initializedOrderRef.current = order.id;
    setTitle(deriveLabReportTitle(order.tests));
    setShowCategorySelect(false);
    setCustomCategory(null);
    setTestDate("");
    setFile(null);
    setFormError("");
  }, [order]);

  const submitMutation = useMutation({
    mutationFn: async (formData) =>
      (await axiosSecure.post(`/admin/lab-orders/${id}/report`, formData)).data,
    onSuccess: async () => {
      // Refresh after the dialog, so the page behind it does not switch to "already completed".
      await Swal.fire({
        icon: "success",
        title: "Report submitted",
        text: "The lab report has been uploaded and the order is marked completed.",
        confirmButtonColor: "#147d78",
      });
      queryClient.invalidateQueries({ queryKey: ["adminLabOrders"] });
      queryClient.invalidateQueries({ queryKey: ["adminLabOrder", id] });
      navigate("/reports");
    },
    onError: async (err) => {
      if (err?.response?.status === 409) {
        const message =
          err?.response?.data?.error?.code === "payment_required"
            ? PAYMENT_REQUIRED_MESSAGE
            : apiErrorMessage(err, "This order is no longer pending.");
        await Swal.fire({
          icon: "error",
          title: "Could not upload",
          text: message,
          confirmButtonColor: "#147d78",
        });
        queryClient.invalidateQueries({ queryKey: ["adminLabOrders"] });
        queryClient.invalidateQueries({ queryKey: ["adminLabOrder", id] });
        navigate("/reports");
        return;
      }
      setFormError(apiErrorMessage(err, "Failed to submit report."));
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (submitMutation.isPending) return;
    const problem = validateRecordForm({
      category: customCategory,
      title,
      testDate,
      file,
      requireCategory: customCategory !== null,
    });
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError("");
    const formData = buildRecordFormData({
      category: customCategory,
      title,
      testDate,
      file,
    });
    submitMutation.mutate(formData);
  };

  if (isLoading || (isPaidOrder && catalogLoading)) {
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content">
          <LoadingState label="Loading lab order" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content">
          <ErrorState
            title="Failed to load lab order"
            description={apiErrorMessage(
              error,
              "Check your connection and try again.",
            )}
            onRetry={refetch}
          />
        </div>
      </div>
    );
  }

  if (isPendingOrder) {
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content space-y-6">
          <PageHeader
            title="Submit diagnostic report"
            description={`Upload the completed report for ${order.patient?.fullName || "this patient"}.`}
            action={
              <Link to="/reports" className="app-action app-action-secondary">
                <HiOutlineArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                Back to lab orders
              </Link>
            }
          />
          <div role="alert" className="app-notice app-notice-warning">
            {PAYMENT_REQUIRED_MESSAGE}
          </div>
          <div>
            <Link to="/reports" className="app-action">
              Back to lab orders
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isPaidOrder) {
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content">
          <EmptyState
            title="Order not found or already completed"
            description="This lab order is no longer waiting for a report."
            action={
              <Link to="/reports" className="app-action">
                Back to lab orders
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const orderedDate = formatOrderDateSummary(order.createdAt);
  const tests = order.tests || [];
  const effectiveCategory = customCategory ?? derivedCategory;

  const categorySlot = (
    <div className="app-field">
      <span className="app-label">Report type</span>
      {!showCategorySelect ? (
        <div className="flex flex-wrap items-center gap-3 min-h-[44px]">
          <span className="inline-flex items-center min-h-[34px] px-3 py-1 rounded-[8px] border border-[rgb(20_125_120/0.22)] bg-brand-soft text-brand-strong text-[14px] font-semibold">
            {categoryLabel(derivedCategory)}
          </span>
          <button
            type="button"
            disabled={submitMutation.isPending}
            onClick={() => setShowCategorySelect(true)}
            className="app-action app-action-secondary app-action-sm"
          >
            Change
          </button>
          <span className="text-[13px] text-muted">
            Matched automatically from requested tests
          </span>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <label htmlFor={categorySelectId} className="sr-only">
            Choose report type
          </label>
          <select
            id={categorySelectId}
            className="app-input app-select flex-1"
            value={effectiveCategory}
            disabled={submitMutation.isPending}
            onChange={(e) => {
              setCustomCategory(e.target.value);
              setFormError("");
            }}
          >
            {CATEGORIES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={submitMutation.isPending}
            onClick={() => {
              setShowCategorySelect(false);
              setCustomCategory(null);
            }}
            className="app-action app-action-secondary app-action-sm shrink-0"
          >
            Use automatic
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Submit diagnostic report"
          description={`Upload the completed report for ${order.patient?.fullName || "this patient"}.`}
          action={
            <Link to="/reports" className="app-action app-action-secondary">
              <HiOutlineArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              Back to lab orders
            </Link>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Order summary */}
          <aside
            className="lg:col-span-5 app-surface p-5 sm:p-6 space-y-5 lg:sticky lg:top-24"
            aria-label="Order summary"
          >
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
              <div className="min-w-0">
                <h2 className="app-section-title">Order summary</h2>
                <p className="text-[13px] text-muted mt-0.5 tabular-nums whitespace-nowrap">
                  {orderedDate.relative ? `${orderedDate.relative} · ` : ""}
                  {orderedDate.absolute}
                  {orderedDate.time ? `, ${orderedDate.time}` : ""}
                </p>
              </div>
              <StatusBadge tone="neutral">Paid — test pending</StatusBadge>
            </div>

            <div className="rounded-[10px] border border-line bg-canvas/70 p-3.5 space-y-1">
              <div className="flex items-center gap-2 text-[13px] font-medium text-muted">
                <HiOutlineUser className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                <span>Patient</span>
              </div>
              <p className="text-[15px] font-semibold text-ink">
                {order.patient?.fullName || "Unknown patient"}
              </p>
              {order.patient?.patientCode && (
                <p className="text-[13px] font-mono text-muted tabular-nums">
                  {order.patient.patientCode}
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <HiOutlineBeaker className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                  Requested tests
                </span>
                <span className="tabular-nums">
                  {tests.length} {tests.length === 1 ? "test" : "tests"}
                </span>
              </div>
              <ul className="divide-y divide-line border border-line rounded-[10px] bg-white">
                {tests.map((t, idx) => (
                  <li
                    key={t.code || idx}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[14px]"
                  >
                    <span className="text-ink font-medium min-w-0 break-words">
                      {t.name}
                    </span>
                    <span className="text-ink font-semibold tabular-nums shrink-0">
                      {formatTaka(t.price)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <dl className="app-panel-soft p-3.5 flex items-center justify-between gap-3">
              <dt className="text-[14px] font-medium text-muted">Order total</dt>
              <dd className="font-display text-lg font-bold text-ink tabular-nums">
                {formatTaka(tests.reduce((sum, t) => sum + (Number(t.price) || 0), 0))}
              </dd>
            </dl>
          </aside>

          {/* Right: Report form */}
          <section className="lg:col-span-7 app-surface p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="app-section-title">Report details</h2>
              <p className="text-[14px] text-muted mt-0.5">
                Verify the report type and title, then attach the signed PDF or image file.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <RecordUploadFields
                categorySlot={categorySlot}
                category={effectiveCategory}
                onCategoryChange={(v) => {
                  setCustomCategory(v);
                  setFormError("");
                }}
                title={title}
                onTitleChange={(v) => {
                  setTitle(v);
                  setFormError("");
                }}
                testDate={testDate}
                onTestDateChange={(v) => {
                  setTestDate(v);
                  setFormError("");
                }}
                file={file}
                onFileChange={(f) => {
                  setFile(f);
                  setFormError("");
                }}
                fileInputRef={fileRef}
                disabled={submitMutation.isPending}
              />

              {formError && (
                <div role="alert" className="app-notice app-notice-danger">
                  {formError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-line">
                <Link to="/reports" className="app-action app-action-secondary">
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={submitMutation.isPending}
                  className="app-action"
                >
                  {submitMutation.isPending
                    ? "Uploading report…"
                    : "Submit report"}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};

export default ReportSubmit;
