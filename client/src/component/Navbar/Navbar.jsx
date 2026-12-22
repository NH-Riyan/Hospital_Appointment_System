import { useContext, useEffect, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router";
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

const iconProps = { size: 16, className: "w-4 h-4 shrink-0", "aria-hidden": true };

const Navbar = () => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuRef = useRef(null);
  const headerRef = useRef(null);

  const { user, loading, logOut } = useContext(AuthContext);
  const navigate = useNavigate();
  const { me, isLoading: meLoading } = useMe();
  const role = me?.role;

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
              ["/reports", "Lab orders", FaClipboardList],
              ["/admin/users", "Users", FaUsers],
            ]
          : role === "doctor"
            ? [
                ["/", "Today", FaHospital],
                ["/appointments", "Appointments", FaCalendarCheck],
                ["/practice", "My practice", FaChartBar],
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
          // Report history and Direct upload live on Lab orders; Departments on Doctors.
          ["/admin/staff", "Staff", FaUserTie],
          ["/admin/audit-log", "Audit log", FaShieldAlt],
        ]
      : role === "patient"
        ? [
            ["/dashboard/records", "My records", FaFileMedical],
            ["/dashboard/myhistory", "Visit history", FaHistory],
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

  const displayName = role === "admin" ? "Administrator" : me?.name || "My account";
  const initials = role === "admin" ? "A" : getInitials(me?.name || user?.email, "U");
  const showPhoto = role !== "admin" && Boolean(me?.photoUrl) && !avatarFailed;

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
      <div className="w-[min(100%-32px,1200px)] sm:w-[min(100%-48px,1200px)] mx-auto h-16 grid grid-cols-[auto_1fr_auto] items-center gap-6">
        <Link to="/" className="inline-flex items-center whitespace-nowrap shrink-0 rounded-[10px]">
          <Logo size={30} />
        </Link>

        <div className="min-w-0 flex justify-center">
          <nav className={`${links.length > 1 ? "hidden lg:flex" : "hidden"} items-center gap-1.5`} aria-label="Main navigation">
            {links.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === "/"} className={navLinkClass}>
                <Icon {...iconProps} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!loading && user && me && <NotificationBell />}
          {loading ? (
            <span className="text-xs text-muted" role="status">
              Loading account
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
                      Profile
                    </Link>
                  )}
                  {accountLinks.map(([to, label, Icon]) => (
                    <Link
                      key={to}
                      role="menuitem"
                      to={to}
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center gap-2.5 w-full min-h-[44px] px-3 py-2 rounded-[10px] text-sm font-medium text-ink hover:bg-canvas transition-colors"
                    >
                      <span className="text-muted inline-flex items-center shrink-0">
                        <Icon {...iconProps} />
                      </span>
                      {label}
                    </Link>
                  ))}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex items-center gap-2.5 w-full min-h-[44px] px-3 py-2 rounded-[10px] text-sm font-medium text-danger hover:bg-danger-soft transition-colors text-left cursor-pointer"
                  >
                    <FaSignOutAlt size={14} aria-hidden="true" />
                    Sign out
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
                Sign in
              </Link>
              <Link to="/auth/register" className="app-action app-action-sm">
                Create account
              </Link>
            </div>
          )}

          <button
            type="button"
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-[10px] border border-line bg-white text-ink hover:bg-canvas transition-colors cursor-pointer"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-panel"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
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
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {[...links, ...accountLinks].map(([to, label, Icon]) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 min-h-[44px] px-3 py-2.5 rounded-[10px] text-[15px] font-medium transition-colors ${
                    isActive
                      ? "bg-brand-soft text-brand-strong font-semibold"
                      : "text-ink/85 hover:bg-canvas"
                  }`
                }
              >
                <Icon {...iconProps} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          {!loading && !user && (
            <div className="pt-3 mt-2 border-t border-line flex flex-col gap-2">
              <Link
                to="/auth/login"
                onClick={() => setMobileOpen(false)}
                className="app-action app-action-secondary w-full"
              >
                Sign in
              </Link>
              <Link
                to="/auth/register"
                onClick={() => setMobileOpen(false)}
                className="app-action w-full"
              >
                Create account
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
};

export default Navbar;
