import { Link } from "react-router";
import Logo from "../Brand/Logo";
import useT from "../../i18n/useT";
import useMe from "../Hooks/useMe";

// The same pages as each role's top navigation; patients and guests get the public set.
const LINKS = {
  doctor: [["/", "Today"], ["/appointments", "Appointments"], ["/practice", "Stats"], ["/dashboard/profile", "Profile"]],
  admin: [["/", "Overview"], ["/admin/appointments", "Appointments"], ["/docList", "Doctors"], ["/reports", "Lab orders"], ["/admin/lab-tests", "Lab tests"], ["/admin/users", "Users"]],
  staff: [["/reports", "Lab orders"], ["/admin/direct-upload", "Upload report"], ["/admin/report-history", "Report history"]],
  assistant: [["/", "Front desk"], ["/assistant/profile", "Profile"]],
  patient: [["/", "Find a doctor"], ["/appointments", "My appointments"], ["/tests", "Lab tests"], ["/dashboard/records", "Medical records"]],
};

const Footer = () => {
  const { t } = useT();
  const { me, isLoading } = useMe();
  const role = me?.role;
  const isPatientOrGuest = !role || role === "patient";
  // Wait for the role, so a doctor never sees the patient links flash in.
  const links = isLoading ? [] : LINKS[role] ?? LINKS.patient;
  return (
    <footer className="bg-navy text-white border-t border-line">
      <div className="w-[min(100%-32px,var(--content-max))] sm:w-[min(100%-48px,var(--content-max))] mx-auto py-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <Link to="/" className="inline-flex items-center rounded-[10px]">
              <Logo size={28} tone="light" />
            </Link>
            <p className="text-white/75 text-sm max-w-md">
              {t("Find verified specialists, book serials, and access your lab reports in one place.")}
            </p>
          </div>

          <nav aria-label={t("Footer navigation")} className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium">
            {links.map(([to, label]) => (
              <Link key={to} to={to} className="inline-flex items-center min-h-[44px] text-white/85 hover:text-white transition-colors">
                {isPatientOrGuest ? t(label) : label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="border-t border-white/15 mt-6 pt-5 text-[13px] text-white/70">
          {t("© {year} MediCare. All rights reserved.", { year: new Date().getFullYear() })}
        </div>
      </div>
    </footer>
  );
};

export default Footer;
