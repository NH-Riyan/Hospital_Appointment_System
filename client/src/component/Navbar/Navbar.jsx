import { useContext, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import { AuthContext } from "../../Context/AuthContext";
import useMe from "../Hooks/useMe";
import {
  FaBars,
  FaCalendarCheck,
  FaChartBar,
  FaChevronDown,
  FaClipboardList,
  FaFileMedical,
  FaFlask,
  FaHistory,
  FaHospital,
  FaPills,
  FaShieldAlt,
  FaSignOutAlt,
  FaTimes,
  FaUpload,
  FaUser,
  FaUserMd,
  FaUserTie,
  FaUsers,
} from "react-icons/fa";
import { getInitials } from "../../utils/doctorName";
import Logo from "../Brand/Logo";
import NotificationBell from "./NotificationBell";
import useT from "../../i18n/useT";

const iconProps = { size: 16, className: "w-4 h-4 shrink-0", "aria-hidden": true };

const Navbar = () => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuRef = useRef(null);
  const headerRef = useRef(null);

  const { user, loading, logOut } = useContext(AuthContext);
  const { t, lang, setLang } = useT();
  const navigate = useNavigate();
  const { me, isLoading: meLoading } = useMe();
  const role = me?.role;
  const isStaffRole =
    role === "doctor" || role === "admin" || role === "assistant" || role === "staff";
  const showLangSwitch = !loading && (!user || role === "patient");
  const isPatientOrGuest = !user || !role || role === "patient";

  useEffect(() => {
    if (isStaffRole && lang === "bn") {
      setLang("en");
    }
  }, [isStaffRole, lang, setLang]);

  const links =
    loading || (user && meLoading)
      ? []
      : !user || !role
        ? [["/", "Home", FaHospital]]
        : role === "admin"
          ? [
              ["/", "Overview", FaHospital],
              ["/admin/appointments", "Appointments", FaCalendarCheck],
              ["/docList", "Doctors", FaUserMd],
              ["/lab", "Lab", FaFlask],
              ["/admin/users", "Users", FaUsers],
              ["/admin/staff", "Staff", FaUserTie],
            ]
          : role === "doctor"
            ? [
                ["/", "Today", FaHospital],
                ["/appointments", "Appointments", FaCalendarCheck],
                ["/practice", "Stats", FaChartBar],
              ]
            : role === "assistant"
              ? [["/", "Patients", FaCalendarCheck]]
              : role === "staff"
                ? [
                    ["/reports", "Lab orders", FaClipboardList],
                    ["/admin/direct-upload", "Upload report", FaUpload],
                    ["/admin/report-history", "Report history", FaHistory],
                  ]
                : [
                    ["/", "Home", FaHospital],
                    ["/appointments", "Appointments", FaCalendarCheck],
                    ["/tests", "Lab tests", FaFlask],
                    ["/user-reports", "Lab orders", FaClipboardList],
                  ];

  // Secondary admin & patient pages: in the account menu on desktop, listed in the mobile panel.
  const accountLinks =
    role === "admin"
      ? [
          // Lab tests live on Lab, Staff in the main bar; Departments on Doctors.
          // Analytics sits with Audit log: both are look-back views.
          ["/admin/analytics", "Analytics", FaChartBar],
          ["/admin/audit-log", "Audit log", FaShieldAlt],
        ]
      : role === "patient"
        ? [
            ["/dashboard/records", "My records", FaFileMedical],
            ["/dashboard/medicines", "My medicines", FaPills],
            ["/dashboard/myhistory", "Visit history", FaHistory],
          ]
        : role === "doctor"
          ? [
              // Doctors have no dashboard sidebar; Profile sits above this in the menu.
              ["/dashboard/myhistory", "Visit history", FaHistory],
            ]
          : role === "assistant"
            ? [
                // Also listed in the mobile panel, so assistants reach it on a phone.
                ["/assistant/profile", "Profile", FaUser],
              ]
            : [];

  useEffect(() => {
    setAvatarFailed(false);
  }, [me?.photoUrl]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!dropdownOpen && !mobileOpen) return undefined;
    const onMouseDown = (e) => {
      if (dropdownOpen && menuRef.current && !menuRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
      if (mobileOpen && headerRef.current && !headerRef.current.contains(e.target)) {
        setMobileOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setDropdownOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [dropdownOpen, mobileOpen]);

  const handleLogout = async () => {
    try {
      await logOut();
      setDropdownOpen(false);
      setMobileOpen(false);
      navigate("/");
    } catch (error) {
      console.error(error.message);
    }
  };

  const displayName =
    role === "admin" ? "Administrator" : me?.name || (isPatientOrGuest ? t("My account") : "My account");
  const initials = role === "admin" ? "A" : getInitials(me?.name || user?.email, "U");
  const showPhoto = role !== "admin" && Boolean(me?.photoUrl) && !avatarFailed;

  const langSwitch = (
    <div
      role="group"
      aria-label={t("Language")}
      className="inline-flex items-center h-9 p-0.5 rounded-[10px] border border-line bg-canvas shrink-0"
    >
      <button
        type="button"
        aria-pressed={lang === "en"}
        onClick={() => setLang("en")}
        className={`h-full px-2.5 rounded-[8px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          lang === "en" ? "bg-brand text-white" : "text-ink/80 hover:text-ink"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        aria-pressed={lang === "bn"}
        onClick={() => setLang("bn")}
        className={`h-full px-2.5 rounded-[8px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          lang === "bn" ? "bg-brand text-white" : "text-ink/80 hover:text-ink"
        }`}
      >
        বাংলা
      </button>
    </div>
  );

  // "Lab" stays highlighted on its two section pages too.
  const { pathname } = useLocation();
  const labActive = ["/lab", "/reports", "/admin/lab-tests"].some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  const navLinkClass = ({ isActive }) =>
    `inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-[10px] text-[15px] font-medium transition-colors whitespace-nowrap [&>svg]:hidden xl:[&>svg]:block ${
      isActive
        ? "bg-brand-soft text-brand-strong font-semibold"
        : "text-ink/85 hover:text-ink hover:bg-[#e9efed]"
    }`;

  return (
    <header
      ref={headerRef}
      className={`sticky top-0 z-50 bg-white supports-[backdrop-filter]:bg-white/80 supports-[backdrop-filter]:backdrop-blur-md border-b border-line transition-shadow ${
        scrolled ? "shadow-[0_1px_3px_rgb(16_42_46/0.06)]" : ""
      }`}
    >
      <div className="w-[min(100%-32px,var(--content-max))] sm:w-[min(100%-48px,var(--content-max))] mx-auto h-[72px] grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:gap-6">
        <Link to="/" className="inline-flex items-center whitespace-nowrap shrink-0 rounded-[10px]">
          <Logo size={30} />
        </Link>

        <div className="min-w-0 flex justify-center">
          <nav className={`${links.length > 1 ? "hidden lg:flex" : "hidden"} items-center gap-1.5`} aria-label={t("Main navigation")}>
            {links.map(([to, label, Icon]) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                className={({ isActive }) => navLinkClass({ isActive: to === "/lab" ? labActive : isActive })}
              >
                <Icon {...iconProps} />
                <span>{isPatientOrGuest ? t(label) : label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {showLangSwitch && <div className="hidden lg:inline-flex">{langSwitch}</div>}
          {!loading && user && me && role === "patient" && <NotificationBell />}
          {loading ? (
            <span className="text-xs text-muted" role="status">
              {t("Loading account")}
            </span>
          ) : user ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                aria-expanded={dropdownOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setDropdownOpen((prev) => !prev);
                  setMobileOpen(false);
                }}
                className="flex items-center gap-2.5 min-h-[44px] rounded-[10px] border border-line bg-white hover:border-brand/45 hover:bg-canvas px-2.5 py-1.5 text-ink transition-colors cursor-pointer"
              >
                {showPhoto ? (
                  <img
                    src={me.photoUrl}
                    alt=""
                    onError={() => setAvatarFailed(true)}
                    className="w-8 h-8 rounded-full object-cover ring-1 ring-line bg-canvas shrink-0"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className={`w-8 h-8 rounded-full ring-1 ring-line flex items-center justify-center text-xs font-bold shrink-0 select-none ${
                      role === "admin" ? "bg-navy text-white" : "bg-brand-soft text-brand-strong"
                    }`}
                  >
                    {initials}
                  </span>
                )}
                <span className="hidden sm:inline max-w-[14ch] truncate text-sm font-semibold text-ink">
                  {displayName}
                </span>
                <FaChevronDown
                  size={12}
                  className={`text-muted transition-transform ${dropdownOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>

              {dropdownOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-[calc(100%+8px)] w-60 bg-white border border-line rounded-[14px] shadow-[0_4px_16px_rgb(16_42_46/0.1)] p-1.5 z-50"
                >
                  <div className="px-3 py-2.5 border-b border-line mb-1">
                    <p className="text-sm font-semibold text-ink truncate">{displayName}</p>
                    <p className="text-xs text-muted break-all">{me?.email || user?.email}</p>
                  </div>
                  {role !== "admin" && role !== "assistant" && role !== "staff" && (
                    <Link
                      role="menuitem"
                      to="/dashboard/profile"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center gap-2.5 w-full min-h-[44px] px-3 py-2 rounded-[10px] text-sm font-medium text-ink hover:bg-canvas transition-colors"
                    >
                      <FaUser size={14} className="text-muted" aria-hidden="true" />
                      {role === "patient" ? t("Profile") : "Profile"}
                    </Link>
                  )}
                  {/* Below desktop the menu panel already lists these, so the dropdown skips them. */}
                  {accountLinks.map(([to, label, Icon]) => (
                    <Link
                      key={to}
                      role="menuitem"
                      to={to}
                      onClick={() => setDropdownOpen(false)}
                      className="hidden lg:flex items-center gap-2.5 w-full min-h-[44px] px-3 py-2 rounded-[10px] text-sm font-medium text-ink hover:bg-canvas transition-colors"
                    >
                      <span className="text-muted inline-flex items-center shrink-0">
                        <Icon {...iconProps} />
                      </span>
                      {role === "patient" ? t(label) : label}
                    </Link>
                  ))}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex items-center gap-2.5 w-full min-h-[44px] px-3 py-2 rounded-[10px] text-sm font-medium text-danger hover:bg-danger-soft transition-colors text-left cursor-pointer"
                  >
                    <FaSignOutAlt size={14} aria-hidden="true" />
                    {isPatientOrGuest ? t("Sign out") : "Sign out"}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="hidden lg:flex items-center gap-2.5">
              <Link
                to="/auth/login"
                className="inline-flex items-center min-h-[44px] px-3.5 py-2 rounded-[10px] text-sm font-semibold text-navy hover:bg-[#e9efed] transition-colors"
              >
                {t("Sign in")}
              </Link>
              <Link to="/auth/register" className="app-action app-action-sm">
                {t("Create account")}
              </Link>
            </div>
          )}

          <button
            type="button"
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-[10px] border border-line bg-white text-ink hover:bg-canvas transition-colors cursor-pointer"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-panel"
            aria-label={mobileOpen ? t("Close navigation menu") : t("Open navigation menu")}
            onClick={() => {
              setMobileOpen((prev) => !prev);
              setDropdownOpen(false);
            }}
          >
            {mobileOpen ? <FaTimes size={16} aria-hidden="true" /> : <FaBars size={16} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          id="mobile-nav-panel"
          className="lg:hidden border-t border-line bg-white px-4 py-3 space-y-1.5 shadow-[0_8px_20px_rgb(16_42_46/0.08)]"
        >
          <nav className="flex flex-col gap-1" aria-label={t("Mobile navigation")}>
            {[...links, ...accountLinks].map(([to, label, Icon]) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 min-h-[44px] px-3 py-2.5 rounded-[10px] text-[15px] font-medium transition-colors ${
                    (to === "/lab" ? labActive : isActive)
                      ? "bg-brand-soft text-brand-strong font-semibold"
                      : "text-ink/85 hover:bg-canvas"
                  }`
                }
              >
                <Icon {...iconProps} />
                <span>{isPatientOrGuest ? t(label) : label}</span>
              </NavLink>
            ))}
          </nav>

          {showLangSwitch && (
            <div className="pt-3 mt-2 border-t border-line flex items-center justify-between gap-3 px-3">
              <span className="text-sm font-medium text-muted">{t("Language")}</span>
              {langSwitch}
            </div>
          )}

          {!loading && !user && (
            <div className="pt-3 mt-2 border-t border-line flex flex-col gap-2">
              <Link
                to="/auth/login"
                onClick={() => setMobileOpen(false)}
                className="app-action app-action-secondary w-full"
              >
                {t("Sign in")}
              </Link>
              <Link
                to="/auth/register"
                onClick={() => setMobileOpen(false)}
                className="app-action w-full"
              >
                {t("Create account")}
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
};

export default Navbar;
