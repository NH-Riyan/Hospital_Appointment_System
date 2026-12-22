import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  HiOutlineBeaker,
  HiOutlineCheck,
  HiOutlineClipboardDocumentList,
  HiOutlineXMark,
} from "react-icons/hi2";
import Swal from "sweetalert2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useFamily from "../../component/Family/useFamily";
import PatientPicker from "../../component/Family/PatientPicker";
import SearchField from "../../component/Admin/SearchField";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { apiErrorMessage, formatTaka } from "../../utils/dhakaDate";
import { categoryLabel } from "../../utils/records";

const MAX_TESTS = 10;

const CATEGORY_TONE = {
  blood_test: "warning",
  xray: "neutral",
  mri: "neutral",
  ct_scan: "neutral",
  prescription: "neutral",
  other: "neutral",
};

// Patient lab-test booking page (lives in the admin folder for historical reasons).
const Test = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [selected, setSelected] = useState([]);
  const [patientId, setPatientId] = useState("");
  const [message, setMessage] = useState("");

  const { family, self, members } = useFamily();
  const activePatientId = patientId || self?.id || "";
  const isForMember = Boolean(self && activePatientId && activePatientId !== self.id);

  const {
    data: catalog = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["labTests"],
    queryFn: async () => (await axiosSecure.get("/lab-tests")).data,
    staleTime: 5 * 60 * 1000,
  });

  const order = useMutation({
    mutationFn: async () => {
      const body = { testCodes: selected.map((t) => t.code) };
      if (isForMember) body.patientId = activePatientId;
      return (await axiosSecure.post("/lab-orders", body)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["labOrders"] });
      setSelected([]);
      setSearchTerm("");
      setMessage("");
      Swal.fire({
        icon: "success",
        title: "Order placed",
        text: "Your lab order has been placed. You can follow it under My lab orders.",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) =>
      setMessage(
        apiErrorMessage(err, "Failed to place the order. Please try again."),
      ),
  });

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        categoryLabel(t.category).toLowerCase().includes(q),
    );
  }, [catalog, searchTerm]);

  const isSelected = (t) => selected.some((s) => s.code === t.code);
  const total = selected.reduce((sum, t) => sum + t.price, 0);

  const toggle = (test) => {
    setMessage("");
    if (isSelected(test)) {
      setSelected(selected.filter((s) => s.code !== test.code));
    } else if (selected.length >= MAX_TESTS) {
      setMessage(`You can order at most ${MAX_TESTS} tests at a time.`);
    } else {
      setSelected([...selected, test]);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (selected.length === 0) {
      setMessage("Please select at least one test.");
      return;
    }
    if (order.isPending) return;
    order.mutate();
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content">
        <PageHeader
          title="Order lab tests"
          description="Select diagnostic tests from the hospital catalog and place an order on your account."
          action={
            <Link to="/user-reports" className="app-action app-action-secondary">
              My lab orders
            </Link>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Order summary */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24">
            <form
              onSubmit={submit}
              className="app-surface p-5 sm:p-6 space-y-5"
            >
              <div>
                <h2 className="app-section-title flex items-center gap-2">
                  <HiOutlineClipboardDocumentList
                    className="w-5 h-5 text-brand shrink-0"
                    aria-hidden="true"
                  />
                  Your order
                </h2>
                <p className="text-sm text-muted mt-0.5">
                  Select up to {MAX_TESTS} tests from the catalog.
                </p>
              </div>

              {selected.length === 0 ? (
                <p className="text-sm text-muted py-2">
                  No tests selected yet.
                </p>
              ) : (
                <ul className="divide-y divide-line border border-line rounded-[10px] max-h-60 overflow-y-auto bg-white">
                  {selected.map((test) => (
                    <li
                      key={test.code}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <span className="font-medium text-ink min-w-0 break-words">
                        {test.name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-semibold text-ink tabular-nums">
                          {formatTaka(test.price)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${test.name}`}
                          onClick={() => toggle(test)}
                          className="min-w-[44px] min-h-[44px] -my-2 -mr-2 inline-flex items-center justify-center rounded-[8px] text-muted hover:text-danger hover:bg-danger-soft transition-colors cursor-pointer"
                        >
                          <HiOutlineXMark className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <dl className="app-stats">
                <div className="app-stat">
                  <dt>Tests selected</dt>
                  <dd>{selected.length}</dd>
                </div>
                <div className="app-stat">
                  <dt>Total estimate</dt>
                  <dd className="text-brand-strong">{formatTaka(total)}</dd>
                </div>
              </dl>

              {message && (
                <p role="alert" className="app-notice app-notice-danger">
                  {message}
                </p>
              )}

              {members.length > 0 && (
                <PatientPicker
                  family={family}
                  value={activePatientId}
                  onChange={setPatientId}
                  legend="Who are the tests for?"
                />
              )}

              <button
                type="submit"
                disabled={order.isPending || selected.length === 0}
                className="app-action w-full"
              >
                {order.isPending ? "Placing order…" : "Place order"}
              </button>
            </form>
          </aside>

          {/* Right: Lab test catalog */}
          <div className="lg:col-span-7">
            {isLoading ? (
              <LoadingState label="Loading lab tests" />
            ) : isError ? (
              <ErrorState
                title="Failed to load the test catalog"
                description={apiErrorMessage(
                  error,
                  "Check your connection and try again.",
                )}
                onRetry={refetch}
              />
            ) : (
              <section className="app-surface p-5 sm:p-6 space-y-5">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="app-section-title flex items-center gap-2">
                      <HiOutlineBeaker
                        className="w-5 h-5 text-brand shrink-0"
                        aria-hidden="true"
                      />
                      Diagnostic test catalog
                    </h2>
                    <span className="text-[13px] text-muted tabular-nums">
                      {filtered.length} of {catalog.length} tests
                    </span>
                  </div>

                  <SearchField
                    id="lab-test-search"
                    label="Search tests"
                    value={searchTerm}
                    onChange={setSearchTerm}
                    onClear={() => setSearchTerm("")}
                    placeholder="Search by test name or category (e.g. CBC, X-ray)…"
                  />
                </div>

                {filtered.length === 0 ? (
                  <EmptyState
                    title={
                      catalog.length === 0
                        ? "No tests available"
                        : "No matching tests"
                    }
                    description={
                      catalog.length === 0
                        ? "No diagnostic tests are available right now."
                        : `No tests matched "${searchTerm}".`
                    }
                    action={
                      searchTerm ? (
                        <button
                          type="button"
                          onClick={() => setSearchTerm("")}
                          className="app-action app-action-secondary"
                        >
                          Clear search
                        </button>
                      ) : undefined
                    }
                  />
                ) : (
                  <>
                    <div className="hidden md:block app-table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Test</th>
                            <th>Category</th>
                            <th className="text-right">Price</th>
                            <th className="text-right">Select</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filtered.map((test) => {
                            const on = isSelected(test);
                            return (
                              <tr
                                key={test.code}
                                className={on ? "bg-brand-soft/60" : undefined}
                              >
                                <td className="font-semibold text-ink text-sm">
                                  {test.name}
                                </td>
                                <td>
                                  <StatusBadge
                                    tone={
                                      CATEGORY_TONE[test.category] || "neutral"
                                    }
                                  >
                                    {categoryLabel(test.category)}
                                  </StatusBadge>
                                </td>
                                <td className="text-right font-semibold text-ink whitespace-nowrap tabular-nums">
                                  {formatTaka(test.price)}
                                </td>
                                <td className="text-right">
                                  <button
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => toggle(test)}
                                    className={`app-action app-action-sm whitespace-nowrap ${
                                      on ? "" : "app-action-secondary"
                                    }`}
                                  >
                                    {on ? (
                                      <>
                                        <HiOutlineCheck
                                          className="w-4 h-4 shrink-0"
                                          aria-hidden="true"
                                        />
                                        Selected
                                      </>
                                    ) : (
                                      "Add"
                                    )}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <ul
                      className="md:hidden divide-y divide-line border border-line rounded-[12px] overflow-hidden bg-white"
                      role="list"
                    >
                      {filtered.map((test) => {
                        const on = isSelected(test);
                        return (
                          <li
                            key={test.code}
                            className={`p-4 flex items-center justify-between gap-3 ${
                              on ? "bg-brand-soft/60" : "bg-white"
                            }`}
                          >
                            <div className="min-w-0 space-y-1">
                              <p className="font-semibold text-ink text-sm break-words">
                                {test.name}
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <StatusBadge
                                  tone={
                                    CATEGORY_TONE[test.category] || "neutral"
                                  }
                                >
                                  {categoryLabel(test.category)}
                                </StatusBadge>
                                <span className="font-semibold text-ink text-sm tabular-nums">
                                  {formatTaka(test.price)}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-pressed={on}
                              onClick={() => toggle(test)}
                              className={`app-action app-action-sm shrink-0 ${
                                on ? "" : "app-action-secondary"
                              }`}
                            >
                              {on ? (
                                <>
                                  <HiOutlineCheck
                                    className="w-4 h-4 shrink-0"
                                    aria-hidden="true"
                                  />
                                  Selected
                                </>
                              ) : (
                                "Add"
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Test;
