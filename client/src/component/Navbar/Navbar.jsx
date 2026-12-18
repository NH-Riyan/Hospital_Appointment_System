import React, { useContext, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router";
import { AuthContext } from "../../Context/AuthContext";
import useMe from "../Hooks/useMe";
import { FaHospital, FaSignOutAlt, FaUser, FaUsers, FaFlask, FaHistory, FaUserMd, FaFileMedical, FaClipboardList, FaCalendarCheck, FaBuilding, FaUpload } from "react-icons/fa";

const Navbar = () => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const { user, loading, logOut } = useContext(AuthContext);
  const navigate = useNavigate();
  const { me, isLoading: meLoading } = useMe();
  const role = me?.role;
  const links = meLoading ? [] : role === "admin" ? [
    ["/", "Overview", <FaHospital />], ["/docList", "Doctors", <FaUserMd />], ["/reports", "Reports", <FaFileMedical />], ["/admin/report-history", "Report history", <FaHistory />], ["/admin/direct-upload", "Direct upload", <FaUpload />], ["/admin/users", "Users", <FaUsers />], ["/admin/departments", "Departments", <FaBuilding />],
  ] : role === "doctor" ? [
    ["/", "Today", <FaHospital />], ["/appointments", "Appointments", <FaCalendarCheck />], ["/dashboard/myhistory", "Visit history", <FaHistory />],
  ] : [
    ["/", "Home", <FaHospital />], ["/appointments", "Appointments", <FaCalendarCheck />], ["/tests", "Lab tests", <FaFlask />], ["/user-reports", "My lab orders", <FaClipboardList />], ["/dashboard/records", "My records", <FaFileMedical />], ["/dashboard/myhistory", "History", <FaHistory />],
  ];

  const handleLogout = async () => {
    try { await logOut(); setDropdownOpen(false); navigate("/"); }
    catch (error) { console.error(error.message); }
  };

  return (
    <header className="app-topbar">
      <div className="app-topbar-inner">
        <Link to="/" className="app-brand" aria-label="MediCare home">
          <span className="app-brand-mark"><FaHospital aria-hidden="true" /></span>
          <span>MediCare</span>
        </Link>
        <nav className="app-nav-links" aria-label="Main navigation">
          {links.map(([to, label, icon]) => <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => `app-nav-link${isActive ? " is-active" : ""}`}>
            <span aria-hidden="true">{icon}</span><span>{label}</span>
          </NavLink>)}
        </nav>
        <div className="app-account">
          {loading ? <span className="app-account-loading" role="status">Loading account</span> : user ? <div className="app-account-menu">
            <button type="button" className="app-account-button" aria-expanded={dropdownOpen} aria-haspopup="menu" onClick={() => setDropdownOpen(!dropdownOpen)}>
              <img src={role === "admin" ? "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%23163d4b'/%3E%3Ctext x='50%25' y='55%25' fill='white' font-size='32' text-anchor='middle' font-family='Arial'%3EA%3C/text%3E%3C/svg%3E" : user?.photoURL || "/default-avatar.png"} alt="" />
              <span className="app-account-name">{role === "admin" ? "Administrator" : user?.displayName || "My account"}</span><span aria-hidden="true">⌄</span>
            </button>
            {dropdownOpen && <div className="app-account-popover" role="menu">
              <div className="app-account-details"><strong>{role === "admin" ? "Administrator" : user?.displayName || user?.email}</strong><span>{user?.email}</span></div>
              {role !== "admin" && <Link role="menuitem" to="/dashboard/profile" onClick={() => setDropdownOpen(false)}><FaUser /> Profile</Link>}
              <button role="menuitem" onClick={handleLogout}><FaSignOutAlt /> Sign out</button>
            </div>}
          </div> : <div className="app-auth-links"><Link to="/auth/login">Sign in</Link><Link className="app-signup" to="/auth/register">Create account</Link></div>}
        </div>
      </div>
      <style>{`
        .app-topbar{background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:50}
        .app-topbar-inner{width:min(100% - 48px,1440px);min-height:68px;margin:auto;display:flex;align-items:center;gap:28px}
        .app-brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--navy);font-size:1.12rem;font-weight:700;white-space:nowrap}
        .app-brand-mark{width:34px;height:34px;border-radius:7px;background:var(--navy);color:#fff;display:grid;place-items:center}
        .app-nav-links{display:flex;align-items:stretch;gap:4px;flex:1;min-height:68px}
        .app-nav-link{display:flex;align-items:center;gap:8px;padding:0 12px;text-decoration:none;color:#53666e;font-size:.88rem;font-weight:550;border-bottom:2px solid transparent}
        .app-nav-link:hover{color:var(--navy);background:#f7f9f9}.app-nav-link.is-active{color:var(--navy);border-color:var(--teal);font-weight:650}
        .app-account{margin-left:auto}.app-account-button{display:flex;align-items:center;gap:9px;border:1px solid transparent;background:#fff;border-radius:6px;padding:5px 8px;color:var(--ink);cursor:pointer}
        .app-account-button:hover{background:#f5f8f8}.app-account-button img{width:32px;height:32px;object-fit:cover;border-radius:50%;border:1px solid var(--line)}
        .app-account-name{max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.85rem;font-weight:600}
        .app-account-menu{position:relative}.app-account-popover{position:absolute;right:0;top:calc(100% + 8px);width:240px;background:#fff;border:1px solid var(--line);border-radius:8px;box-shadow:0 12px 32px #173b4a20;padding:6px;z-index:60}
        .app-account-details{display:grid;gap:4px;padding:12px;border-bottom:1px solid var(--line);font-size:.82rem}.app-account-details span{color:var(--muted);font-size:.75rem;overflow-wrap:anywhere}
        .app-account-popover a,.app-account-popover button{width:100%;display:flex;align-items:center;gap:10px;text-align:left;padding:10px;border:0;border-radius:5px;background:#fff;color:var(--ink);text-decoration:none;font-size:.85rem;cursor:pointer}
        .app-account-popover a:hover,.app-account-popover button:hover{background:#f1f6f6}.app-auth-links{display:flex;align-items:center;gap:14px;font-size:.88rem;font-weight:600}.app-auth-links a{text-decoration:none;color:var(--navy)}.app-auth-links .app-signup{background:var(--teal);color:white;padding:9px 13px;border-radius:5px}
        .app-account-loading{color:var(--muted);font-size:.82rem}
        @media(max-width:850px){.app-topbar-inner{width:calc(100% - 28px);flex-wrap:wrap;gap:10px;padding-top:10px}.app-nav-links{order:3;width:100%;overflow:auto;min-height:48px}.app-nav-link{padding:0 10px;white-space:nowrap}.app-account{margin-left:auto}.app-account-name{display:none}}
      `}</style>
    </header>
  );
};

export default Navbar;
