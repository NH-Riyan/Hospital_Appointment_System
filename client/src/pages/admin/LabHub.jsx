import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { HiOutlineBeaker, HiOutlineArrowRight, HiOutlineClock } from "react-icons/hi2";
import { PageHeader } from "../../component/UI";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";

const STATUSES = [
  { status: "pending", label: "Pending", dot: "bg-warn" },
  { status: "paid", label: "Paid", dot: "bg-brand" },
  { status: "completed", label: "Completed", dot: "bg-success" },
  { status: "cancelled", label: "Cancelled", dot: "bg-danger" },
];

const panel = "rounded-[20px] border border-line bg-surface shadow-[var(--card-shadow)]";

function LabOrders() {
  const axiosSecure = useAxiosSecure();
  const { data, isLoading, isError, error, refetch } = useQuery({
    // The "adminLabOrders" prefix means lab changes elsewhere refresh these counts.
    queryKey: ["adminLabOrders", "hubCounts"],
    queryFn: async () =>
      (await axiosSecure.get("/admin/lab-orders", { params: { status: "pending", page: 1, limit: 1 } })).data,
  });
  const counts = data?.counts ?? {};

  return (
    <section aria-labelledby="lab-orders-heading" className={`p-6 sm:p-7 ${panel}`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="lab-orders-heading" className="font-display text-[20px] font-semibold text-ink">
          Lab orders
        </h2>
        <Link to="/admin/report-history" className="app-action app-action-secondary">
          <HiOutlineClock className="h-4 w-4" aria-hidden="true" />
          Report history
        </Link>
      </div>

      {isError ? (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-danger">{apiErrorMessage(error, "Couldn't load the lab order counts.")}</p>
          <button type="button" onClick={() => refetch()} className="app-action app-action-secondary app-action-sm">
            Try again
          </button>
        </div>
      ) : (
        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {STATUSES.map(({ status, label, dot }) => (
            <div key={status} className="rounded-2xl bg-[#f5f8f7] px-4 py-3.5">
              <dt className="flex items-center gap-2 text-[13px] font-medium text-muted">
                <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
                {label}
              </dt>
              <dd className="mt-1 text-[22px] font-semibold tabular-nums text-ink">
                {isLoading ? <span className="inline-block h-6 w-8 animate-pulse rounded-md bg-line align-middle" /> : (counts[status] ?? 0)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function LabTests() {
  return (
    <section
      className={`group relative flex items-center gap-5 p-6 transition-[border-color,box-shadow] duration-200 hover:border-brand/40 hover:shadow-[0_14px_32px_-16px_rgb(16_42_46/0.25)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand sm:p-7 ${panel}`}
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand" aria-hidden="true">
        <HiOutlineBeaker className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-[20px] font-semibold text-ink">
          <Link to="/admin/lab-tests" className="outline-none after:absolute after:inset-0 after:content-['']">
            Lab tests
          </Link>
        </h2>
        <p className="mt-1 text-sm text-muted">Add tests, change their prices and choose which ones patients can order.</p>
      </div>
      <HiOutlineArrowRight
        className="h-5 w-5 shrink-0 text-brand transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </section>
  );
}

const LabHub = () => (
  <div className="bg-canvas min-h-screen">
    <div className="app-content space-y-5">
      <PageHeader title="Lab" description="See where lab orders stand and manage the tests patients can order." />
      <LabOrders />
      <LabTests />
    </div>
  </div>
);

export default LabHub;
