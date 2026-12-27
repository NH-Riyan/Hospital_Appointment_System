import { useEffect, useRef } from "react";
import { NavLink, Outlet, ScrollRestoration, useLocation } from "react-router";
import { scrollKey } from "../utils/scrollKey";
import Navbar from "../component/Navbar/Navbar";
import useMe from "../component/Hooks/useMe";
import useT from "../i18n/useT";
import { HiOutlineStar, HiOutlineFolderOpen, HiOutlineBeaker, HiOutlineUsers, HiOutlineClipboardDocumentList, HiOutlineUserCircle } from "react-icons/hi2";

const DashboardLayout = () => {
  const { t } = useT();
  const { me, isLoading: meLoading } = useMe();
  const role = me?.role;
  const isDoctor = role === "doctor";
  const navRef = useRef(null);
  const { pathname } = useLocation();
  // On phones and tablets the menu is one sideways row: keep the open page's link in view.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector(".is-active");
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [pathname, meLoading]);
  const navItems = [
    ["/dashboard/profile", "Profile", HiOutlineUserCircle],
    ...(!meLoading && role === "doctor" ? [
      ["/dashboard/myhistory", "History", HiOutlineClipboardDocumentList],
    ] : []),
    ...(!meLoading && role === "patient" ? [
      ["/dashboard/reviews", "Reviews", HiOutlineStar],
      ["/dashboard/records", "My records", HiOutlineFolderOpen],
      ["/dashboard/medicines", "My medicines", HiOutlineBeaker],
      ["/dashboard/family", "Family", HiOutlineUsers],
      ["/dashboard/myhistory", "Visit history", HiOutlineClipboardDocumentList],
    ] : []),
  ];
  return <div className="app-page">
    <Navbar />
    <div className={`app-dashboard-layout${isDoctor ? " is-single" : ""}`}>
      {/* Doctors reach Profile and Visit history from the account menu, so they get no sidebar. */}
      {!isDoctor && <aside className="app-dashboard-aside" aria-label={t("Account navigation")}>
        <p className="app-dashboard-label">{t("My account")}</p>
        <nav ref={navRef}>{navItems.map(([to, label, Icon]) => <NavLink key={to} to={to} className={({ isActive }) => `app-dashboard-link${isActive ? " is-active" : ""}`}>
          <span className="app-dashboard-icon" aria-hidden="true"><Icon size={16} /></span>{isDoctor ? label : t(label)}
        </NavLink>)}</nav>
      </aside>}
      <main className="app-dashboard-main"><Outlet /></main>
      <ScrollRestoration getKey={scrollKey} />
    </div>
    <style>{`
      .app-dashboard-layout{display:grid;grid-template-columns:264px minmax(0,1fr);min-height:calc(100vh / var(--ui-zoom, 1) - 72px)}
      .app-dashboard-layout.is-single{grid-template-columns:minmax(0,1fr)}.is-single .app-dashboard-main .app-content{width:min(100% - 48px,var(--content-max))}
      .app-dashboard-aside{background:#fff;border-right:1px solid var(--line);padding:24px 16px}
      .app-dashboard-brand{padding:4px 12px 16px;margin-bottom:16px;border-bottom:1px solid var(--line)}
      .app-dashboard-label{margin:0 12px 8px;color:var(--muted);font-size:.8125rem;font-weight:600}
      .app-dashboard-aside nav{display:grid;gap:4px}
      .app-dashboard-link{display:flex;align-items:center;gap:12px;min-height:44px;padding:10px 12px;border-radius:10px;color:var(--muted);text-decoration:none;font-size:.9375rem;font-weight:500;transition:background-color .15s ease,color .15s ease}
      .app-dashboard-icon{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;flex-shrink:0}
      .app-dashboard-link:hover{background:#eef3f1;color:var(--ink)}
      .app-dashboard-link.is-active{background:var(--teal-soft);color:var(--teal-strong);font-weight:600}
      .app-dashboard-main{min-width:0}.app-dashboard-main .app-content{width:min(100% - 48px,1080px)}.app-dashboard-main>div{background:transparent!important}
      @media(max-width:1023px){.app-dashboard-layout{grid-template-columns:minmax(0,1fr)}.app-dashboard-aside{min-width:0;padding:10px 16px;border-right:0;border-bottom:1px solid var(--line)}.app-dashboard-brand,.app-dashboard-label{display:none}.app-dashboard-aside nav{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;position:relative}.app-dashboard-aside nav::-webkit-scrollbar{display:none}.app-dashboard-link{white-space:nowrap;min-height:44px;padding:8px 14px;font-size:.875rem}}
    `}</style>
  </div>;
};

export default DashboardLayout;
