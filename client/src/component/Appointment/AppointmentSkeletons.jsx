import useT from "../../i18n/useT";

const Bar = ({ className = "" }) => (
  <div className={`animate-pulse rounded-[8px] bg-[#e5ecea] ${className}`} aria-hidden="true" />
);

export const AppointmentListSkeleton = () => {
  const { t } = useT();
  return (
  <div className="space-y-6" role="status" aria-live="polite" aria-label={t("Loading your appointments")}>
    {/* Next up hero skeleton */}
    <div className="app-surface p-5 sm:p-6 space-y-5">
      <Bar className="w-20 h-4" />
      <div className="flex flex-col md:flex-row md:items-stretch justify-between gap-5">
        <div className="flex items-center gap-4 flex-1">
          <Bar className="w-[72px] h-[72px] rounded-[12px] shrink-0" />
          <div className="space-y-2 flex-1">
            <Bar className="w-48 h-5" />
            <Bar className="w-32 h-4" />
            <Bar className="w-28 h-4" />
          </div>
        </div>
        <Bar className="w-full md:w-72 h-28 rounded-[12px] shrink-0" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Bar className="w-24 h-7" />
        <Bar className="w-20 h-7" />
        <Bar className="w-24 h-7" />
      </div>
      <div className="pt-4 border-t border-line flex flex-col sm:flex-row gap-2.5">
        <Bar className="w-full sm:w-36 h-11 rounded-[10px]" />
        <Bar className="w-full sm:w-28 h-11 rounded-[10px] sm:ml-auto" />
      </div>
    </div>

    {/* Month group skeleton */}
    <div className="space-y-3">
      <Bar className="w-32 h-4" />
      {[0, 1].map((idx) => (
        <div key={idx} className="app-surface p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 flex-1 min-w-0">
            <Bar className="w-[68px] h-[74px] rounded-[12px] shrink-0" />
            <div className="space-y-2.5 flex-1">
              <div className="flex items-center gap-3">
                <Bar className="w-12 h-12 rounded-[12px] shrink-0" />
                <div className="space-y-2">
                  <Bar className="w-40 h-4" />
                  <Bar className="w-28 h-4" />
                </div>
              </div>
              <Bar className="w-56 h-4" />
            </div>
          </div>
          <Bar className="hidden sm:block w-20 h-7 shrink-0" />
        </div>
      ))}
    </div>
  </div>
  );
};

export const AppointmentDetailsSkeleton = () => {
  const { t } = useT();
  return (
  <div className="bg-canvas min-h-screen" role="status" aria-live="polite" aria-label={t("Loading appointment")}>
    <div className="app-content space-y-6">
      <Bar className="w-36 h-5" />
      <div className="app-surface p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <Bar className="w-32 h-14" />
          <Bar className="w-28 h-7" />
        </div>
        <Bar className="w-full h-24 rounded-[12px]" />
        <Bar className="w-3/4 h-4" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 app-surface p-5 sm:p-6 space-y-4">
          <Bar className="w-36 h-5" />
          <Bar className="w-full h-36" />
        </div>
        <div className="lg:col-span-7 app-surface p-5 sm:p-6 space-y-4">
          <Bar className="w-36 h-5" />
          <Bar className="w-full h-28" />
        </div>
      </div>
    </div>
  </div>
  );
};
