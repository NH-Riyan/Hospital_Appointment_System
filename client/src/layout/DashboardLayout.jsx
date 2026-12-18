import React from "react";
import { NavLink, Outlet } from "react-router";
import Navbar from "../component/Navbar/Navbar";
import useMe from "../component/Hooks/useMe";
import { HiOutlineStar, HiOutlineFolderOpen, HiOutlineClipboardDocumentList, HiOutlineUserCircle } from "react-icons/hi2";

const DashboardLayout = () => {
  const { me, isLoading: meLoading } = useMe();
  const role = me?.role;
  const navItems = [
    ["/dashboard/profile", "Profile", <HiOutlineUserCircle />],
    ...(!meLoading && role === "patient" ? [["/dashboard/reviews", "Reviews", <HiOutlineStar />]] : []),
    ...(!meLoading && role === "patient" ? [["/dashboard/records", "My records", <HiOutlineFolderOpen />]] : []),
    ["/dashboard/myhistory", "Visit history", <HiOutlineClipboardDocumentList />],
  ];
  return <div className="app-page">
    <Navbar />
    <div className="app-dashboard-layout">
      <aside className="app-dashboard-aside" aria-label="Account navigation">
        <p className="app-dashboard-label">My account</p>
        <nav>{navItems.map(([to, label, icon]) => <NavLink key={to} to={to} className={({ isActive }) => `app-dashboard-link${isActive ? " is-active" : ""}`}>
          <span aria-hidden="true">{icon}</span>{label}
        </NavLink>)}</nav>
      </aside>
      <main className="app-dashboard-main"><Outlet /></main>
    </div>
    <style>{`
      .app-dashboard-layout{display:grid;grid-template-columns:228px minmax(0,1fr);min-height:calc(100vh - 68px)}
      .app-dashboard-aside{background:#fff;border-right:1px solid var(--line);padding:26px 14px}
      .app-dashboard-label{margin:0 12px 12px;color:#74868c;font-size:.76rem;font-weight:650}
      .app-dashboard-aside nav{display:grid;gap:3px}.app-dashboard-link{display:flex;align-items:center;gap:11px;padding:11px 12px;border-radius:5px;color:#53666e;text-decoration:none;font-size:.88rem;font-weight:550}
      .app-dashboard-link:hover{background:#f3f7f7;color:var(--navy)}.app-dashboard-link.is-active{background:#e8f3f2;color:#116c68;font-weight:650}
      .app-dashboard-main{min-width:0;overflow:hidden}.app-dashboard-main>div{background:transparent!important}
      @media(max-width:700px){.app-dashboard-layout{grid-template-columns:1fr}.app-dashboard-aside{padding:10px 14px;border-right:0;border-bottom:1px solid var(--line)}.app-dashboard-label{display:none}.app-dashboard-aside nav{display:flex;overflow-x:auto}.app-dashboard-link{white-space:nowrap}}
    `}</style>
  </div>;
};

export default DashboardLayout;
