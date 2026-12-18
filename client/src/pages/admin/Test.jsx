import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FaSearch, FaFlask, FaCheckCircle, FaTimes, FaReceipt } from "react-icons/fa";
import Swal from "sweetalert2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { ErrorState, LoadingState, PageHeader } from "../../component/UI";
import { apiErrorMessage } from "../../utils/dhakaDate";

const MAX_TESTS = 10;

// Patient lab-test booking page (lives in the admin folder for historical reasons).
const Test = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [selected, setSelected] = useState([]);
  const [message, setMessage] = useState("");

  const { data: catalog = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["labTests"],
    queryFn: async () => (await axiosSecure.get("/lab-tests")).data,
    staleTime: 5 * 60 * 1000,
  });

  const order = useMutation({
    mutationFn: async () => (await axiosSecure.post("/lab-orders", { testCodes: selected.map((t) => t.code) })).data,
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
    onError: (err) => setMessage(apiErrorMessage(err, "Failed to place the order. Please try again.")),
  });

  const filtered = catalog.filter((t) => t.name.toLowerCase().includes(searchTerm.toLowerCase()));
  const isSelected = (t) => selected.some((s) => s.code === t.code);
  const total = selected.reduce((sum, t) => sum + t.price, 0);

  const toggle = (test) => {
    setMessage("");
    if (isSelected(test)) setSelected(selected.filter((s) => s.code !== test.code));
    else if (selected.length >= MAX_TESTS) setMessage(`You can order at most ${MAX_TESTS} tests at a time.`);
    else setSelected([...selected, test]);
  };

  const submit = (e) => {
    e.preventDefault();
    if (selected.length === 0) return setMessage("Please select at least one test.");
    if (order.isPending) return;
    order.mutate();
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content">
        <PageHeader
          title="Order lab tests"
          description="Tests are ordered on your account. Pick the diagnostic tests you need."
          action={<Link to="/user-reports" className="app-action app-action-secondary">View my lab orders</Link>}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5">
            <form onSubmit={submit} className="app-surface p-5 sm:p-6 lg:sticky lg:top-6 space-y-5">
              <div>
                <h2 className="app-section-title flex items-center gap-2">
                  <FaReceipt className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                  Your order
                </h2>
                <p className="text-sm text-muted mt-1">Tests are ordered on your account. Pick the tests you need.</p>
              </div>

              {selected.length === 0 ? (
                <p className="text-sm text-muted py-2">No tests selected yet.</p>
              ) : (
                <ul className="divide-y divide-line border border-line rounded-lg max-h-56 overflow-y-auto bg-white">
                  {selected.map((test) => (
                    <li key={test.code} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                      <span className="font-medium text-ink min-w-0 break-words">{test.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold text-ink tabular-nums">৳ {test.price}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${test.name}`}
                          onClick={() => toggle(test)}
                          className="p-1.5 rounded text-muted hover:text-danger hover:bg-danger-soft transition-colors"
                        >
                          <FaTimes className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <dl className="app-stats">
                <div className="app-stat">
                  <dt>Items selected</dt>
                  <dd>{selected.length}</dd>
                </div>
                <div className="app-stat">
                  <dt>Total estimate</dt>
                  <dd className="text-brand">৳ {total}</dd>
                </div>
              </dl>

              {message && <p role="alert" className="app-notice app-notice-danger">{message}</p>}

              <button
                type="submit"
                disabled={order.isPending || selected.length === 0}
                className="app-action w-full"
              >
                {order.isPending ? "Placing order…" : <>Place order <FaCheckCircle className="w-4 h-4" aria-hidden="true" /></>}
              </button>
              <Link to="/user-reports" className="app-link block text-center text-sm">
                View my lab orders
              </Link>
            </form>
          </div>

          <div className="lg:col-span-7">
            {isLoading ? (
              <LoadingState label="Loading tests" />
            ) : isError ? (
              <ErrorState title="Failed to load the test list" onRetry={refetch} />
            ) : (
              <section className="app-surface p-5 sm:p-6 space-y-5">
                <div className="space-y-4">
                  <h2 className="app-section-title flex items-center gap-2">
                    <FaFlask className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                    Diagnostic tests
                  </h2>
                  <div className="app-field">
                    <label htmlFor="lab-test-search" className="app-label">Search tests</label>
                    <div className="relative">
                      <FaSearch className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                      <input
                        id="lab-test-search"
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search for a test (e.g., CBC, Lipid)..."
                        className="app-input"
                        style={{ paddingLeft: "2.5rem" }}
                      />
                    </div>
                  </div>
                </div>

                {filtered.length > 0 ? (
                  <div className="divide-y divide-line border border-line rounded-lg max-h-[540px] overflow-y-auto bg-white">
                    {filtered.map((test) => {
                      const on = isSelected(test);
                      return (
                        <button
                          type="button"
                          key={test.code}
                          aria-pressed={on}
                          onClick={() => toggle(test)}
                          className={`w-full text-left flex items-center justify-between gap-4 px-4 py-3.5 cursor-pointer transition-colors ${
                            on ? "bg-brand-soft text-navy" : "bg-white hover:bg-slate-50 text-ink"
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <span
                              aria-hidden="true"
                              className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                on ? "border-brand bg-brand text-white" : "border-line bg-white"
                              }`}
                            >
                              {on && <FaCheckCircle className="w-3 h-3" />}
                            </span>
                            <span className="font-medium text-sm sm:text-base break-words">{test.name}</span>
                          </span>
                          <span className={`font-semibold text-sm sm:text-base tabular-nums shrink-0 ${on ? "text-brand-strong" : "text-ink"}`}>
                            ৳ {test.price}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-12 px-4 text-center text-sm text-muted border border-line rounded-lg bg-canvas">
                    <p className="font-medium text-ink">
                      {catalog.length === 0 ? "No tests are available right now." : `No tests found matching "${searchTerm}"`}
                    </p>
                  </div>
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
