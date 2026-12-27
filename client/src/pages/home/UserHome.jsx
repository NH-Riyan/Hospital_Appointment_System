import { HiOutlineCalendarDays, HiOutlineClock, HiOutlineDocumentText } from "react-icons/hi2";
import Banner from "../../component/Banner/Banner";
import Reviews from "../../component/Reviews/Reviews";
import useT from "../../i18n/useT";

const UserHome = () => {
  const { t } = useT();

  return (
    <div className="app-content">
      {/* HERO & SPECIALTY DIRECTORY / RESULTS */}
      <Banner />

      {/* HOW CLINIC VISITS WORK */}
      <section className="mt-10 sm:mt-12 space-y-5">
        <div>
          <h2 className="app-section-title">
            {t("How clinic visits work")}
          </h2>
          <p className="text-[15px] text-muted mt-1 max-w-2xl">
            {t("Find a specialist, confirm your serial, and keep your lab reports organized.")}
          </p>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <li className="app-surface p-5 space-y-3">
            <span className="app-icon-chip" aria-hidden="true">
              <HiOutlineCalendarDays className="w-[18px] h-[18px]" />
            </span>
            <div className="space-y-1">
              <h3 className="text-[15px] font-semibold text-ink flex items-baseline gap-2">
                <span className="text-sm font-medium text-muted tabular-nums">1</span>
                <span>{t("Choose a doctor and day")}</span>
              </h3>
              <p className="text-sm text-muted">
                {t("Check the doctor's open clinic days and select the visit type you need.")}
              </p>
            </div>
          </li>

          <li className="app-surface p-5 space-y-3">
            <span className="app-icon-chip" aria-hidden="true">
              <HiOutlineClock className="w-[18px] h-[18px]" />
            </span>
            <div className="space-y-1">
              <h3 className="text-[15px] font-semibold text-ink flex items-baseline gap-2">
                <span className="text-sm font-medium text-muted tabular-nums">2</span>
                <span>{t("Get your serial and estimated time")}</span>
              </h3>
              <p className="text-sm text-muted">
                {t("Your serial number and estimated consultation window are assigned immediately upon booking.")}
              </p>
            </div>
          </li>

          <li className="app-surface p-5 space-y-3">
            <span className="app-icon-chip" aria-hidden="true">
              <HiOutlineDocumentText className="w-[18px] h-[18px]" />
            </span>
            <div className="space-y-1">
              <h3 className="text-[15px] font-semibold text-ink flex items-baseline gap-2">
                <span className="text-sm font-medium text-muted tabular-nums">3</span>
                <span>{t("Share records and view lab reports")}</span>
              </h3>
              <p className="text-sm text-muted">
                {t("Attach past prescriptions or test results to a visit and download completed hospital reports.")}
              </p>
            </div>
          </li>
        </ol>
      </section>

      {/* REVIEWS */}
      <div className="mt-10 sm:mt-12">
        <Reviews />
      </div>
    </div>
  );
};

export default UserHome;
