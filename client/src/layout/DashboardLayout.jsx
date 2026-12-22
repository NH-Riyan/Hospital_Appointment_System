import { Link, NavLink, Outlet, ScrollRestoration } from "react-router";
import Navbar from "../component/Navbar/Navbar";
import Logo from "../component/Brand/Logo";
import useMe from "../component/Hooks/useMe";
import { HiOutlineStar, HiOutlineFolderOpen, HiOutlineUsers, HiOutlineClipboardDocumentList, HiOutlineUserCircle } from "react-icons/hi2";

const DashboardLayout = () => {
  const { me, isLoading: meLoading } = useMe();
  const role = me?.role;
  const navItems = [
    ["/dashboard/profile", "Profile", HiOutlineUserCircle],
    ...(!meLoading && role === "doctor" ? [
      ["/dashboard/myhistory", "History", HiOutlineClipboardDocumentList],
    ] : []),
    ...(!meLoading && role === "patient" ? [
      ["/dashboard/reviews", "Reviews", HiOutlineStar],
      ["/dashboard/records", "My records", HiOutlineFolderOpen],
      ["/dashboard/family", "Family", HiOutlineUsers],
      ["/dashboard/myhistory", "Visit history", HiOutlineClipboardDocumentList],
    ] : []),
  ];
  return <div className="app-page">
    <Navbar />
    <div className="app-dashboard-layout">
      <aside className="app-dashboard-aside" aria-label="Account navigation">
        <div className="app-dashboard-brand">
          <Link to="/" className="inline-flex items-center rounded-md">
            <Logo size={26} />
          </Link>
        </div>
        <p className="app-dashboard-label">My account</p>
        <nav>{navItems.map(([to, label, Icon]) => <NavLink key={to} to={to} className={({ isActive }) => `app-dashboard-link${isActive ? " is-active" : ""}`}>
          <span className="app-dashboard-icon" aria-hidden="true"><Icon size={16} /></span>{label}
        </NavLink>)}</nav>
      </aside>
      <main className="app-dashboard-main"><Outlet /></main>
      <ScrollRestoration />
    </div>
    <style>{`
      .app-dashboard-layout{display:grid;grid-template-columns:240px minmax(0,1fr);min-height:calc(100vh - 64px)}
      .app-dashboard-aside{background:#fff;border-right:1px solid var(--line);padding:24px 16px}
      .app-dashboard-brand{padding:4px 12px 16px;margin-bottom:16px;border-bottom:1px solid var(--line)}
      .app-dashboard-label{margin:0 12px 8px;color:var(--muted);font-size:.8125rem;font-weight:600}
      .app-dashboard-aside nav{display:grid;gap:4px}
      .app-dashboard-link{display:flex;align-items:center;gap:12px;min-height:44px;padding:10px 12px;border-radius:10px;color:var(--muted);text-decoration:none;font-size:.9375rem;font-weight:500;transition:background-color .15s ease,color .15s ease}
      .app-dashboard-icon{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;flex-shrink:0}
      .app-dashboard-link:hover{background:#eef3f1;color:var(--ink)}
      .app-dashboard-link.is-active{background:var(--teal-soft);color:var(--teal-strong);font-weight:600}
      .app-dashboard-main{min-width:0}.app-dashboard-main>div{background:transparent!important}
      @media(max-width:768px){.app-dashboard-layout{grid-template-columns:1fr}.app-dashboard-aside{padding:10px 16px;border-right:0;border-bottom:1px solid var(--line)}.app-dashboard-brand,.app-dashboard-label{display:none}.app-dashboard-aside nav{display:flex;gap:6px;overflow-x:auto}.app-dashboard-link{white-space:nowrap;min-height:44px;padding:8px 14px;font-size:.875rem}}
    `}</style>
  </div>;
};

export default DashboardLayout;
