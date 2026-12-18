import { useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import { FaArrowLeft, FaFlask, FaUser } from "react-icons/fa";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import RecordUploadFields, {
  buildRecordFormData,
  validateRecordForm,
} from "../../component/Admin/RecordUploadFields";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "../../component/UI";
import {
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
  formatTaka,
} from "../../utils/dhakaDate";

const ReportSubmit = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const fileRef = useRef(null);

  const [category, setCategory] = useState("blood_test");
  const [title, setTitle] = useState("");
  const [testDate, setTestDate] = useState("");
  const [file, setFile] = useState(null);
  const [formError, setFormError] = useState("");

  const {
    data: pendingOrders = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminLabOrders", "pending"],
    queryFn: async () =>
      (
        await axiosSecure.get("/admin/lab-orders", {
          params: { status: "pending" },
        })
      ).data,
  });

  const order = useMemo(
    () => pendingOrders.find((o) => o.id === id) || null,
    [pendingOrders, id],
  );

  const submitMutation = useMutation({
    mutationFn: async (formData) =>
      (await axiosSecure.post(`/admin/lab-orders/${id}/report`, formData)).data,
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ["adminLabOrders"] });
      await Swal.fire({
        icon: "success",
        title: "Report submitted",
        text: "The lab report has been uploaded and the order is marked completed.",
        confirmButtonColor: "#147d78",
      });
      navigate("/reports");
    },
    onError: async (err) => {
      if (err?.response?.status === 409) {
        await Swal.fire({
          icon: "error",
          title: "Could not upload",
          text: "This order is no longer pending.",
          confirmButtonColor: "#147d78",
        });
        queryClient.invalidateQueries({ queryKey: ["adminLabOrders"] });
        navigate("/reports");
        return;
      }
      setFormError(apiErrorMessage(err, "Failed to submit report."));
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (submitMutation.isPending) return;
    const problem = validateRecordForm({ category, title, testDate, file });
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError("");
    const formData = buildRecordFormData({ category, title, testDate, file });
    submitMutation.mutate(formData);
  };

  if (isLoading) {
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

  if (!order) {
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content">
          <EmptyState
            title="Order not found or already completed"
            description="This lab order is not in the pending queue."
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

  const orderedLabel = order.createdAt
    ? formatDateLabel(dhakaToday(new Date(order.createdAt)))
    : "—";

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Submit diagnostic report"
          description={
            <>
              Order ID: <span className="font-mono">{order.id}</span> &middot;{" "}
              Ordered {orderedLabel}
            </>
          }
          action={
            <Link to="/reports" className="app-action app-action-secondary">
              <FaArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to lab orders
            </Link>
          }
        />

        <div className="app-surface p-5 sm:p-6 space-y-6 max-w-4xl">
          {/* Order Summary */}
          <div className="grid sm:grid-cols-2 gap-4 rounded-lg bg-canvas border border-line p-4">
            <div>
              <p className="text-xs font-semibold text-muted flex items-center gap-1.5 mb-1">
                <FaUser className="w-3.5 h-3.5 text-brand" aria-hidden="true" />{" "}
                Patient
              </p>
              <p className="font-semibold text-ink">
                {order.patient?.fullName}
              </p>
              {order.patient?.patientCode && (
                <p className="text-xs font-mono text-muted mt-0.5">
                  {order.patient.patientCode}
                </p>
              )}
            </div>

            <div>
              <p className="text-xs font-semibold text-muted flex items-center gap-1.5 mb-1">
                <FaFlask className="w-3.5 h-3.5 text-brand" aria-hidden="true" />{" "}
                Requested tests ({formatTaka(order.total)})
              </p>
              <ul className="space-y-1 text-sm text-ink">
                {(order.tests || []).map((t, idx) => (
                  <li key={t.code || idx}>
                    {t.name} &middot; {formatTaka(t.price)}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Record Form */}
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <RecordUploadFields
              category={category}
              onCategoryChange={(v) => {
                setCategory(v);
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
        </div>
      </div>
    </div>
  );
};

export default ReportSubmit;
