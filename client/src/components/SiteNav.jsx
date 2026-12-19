import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Logo from "./Logo";
import NotificationBell from "./NotificationBell";
import "./auth.css"; // logo styles
import "./site.css";
import "./nav.css";

// Links for people who are not signed in
const GUEST = [
  { to: "/", label: "Home", end: true },
  { to: "/users", label: "Users" },
  { to: "/pharmacies", label: "Pharmacies" },
  { to: "/how-it-works", label: "How it works" },
];

// Links for each kind of signed-in account
const BY_ROLE = {
  user: [
    { to: "/dashboard", label: "Dashboard" },
    { to: "/search", label: "Search", also: ["/medicine"] },
    { to: "/reservations", label: "Reservations" },
    { to: "/orders", label: "Orders" },
    { to: "/urgent", label: "Urgent" },
  ],
  pharmacy: [
    { to: "/pharmacy", label: "Dashboard", end: true },
    { to: "/pharmacy/stock", label: "Stock" },
  ],
  admin: [{ to: "/admin", label: "Pharmacies" }],
};

const ROLE_NAME = { user: "Customer", pharmacy: "Pharmacy", admin: "Admin" };

// Round button with the person's initials. It opens a small panel with their name, role and Sign out.
function Account({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const initials = (user.name || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    const onClick = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  return (
    <div className={`site-acct${open ? " open" : ""}`} ref={box}>
      <button type="button" className="site-acct-btn" aria-expanded={open} aria-controls="site-acct-panel" onClick={() => setOpen(!open)}>
        <span className="site-avatar" aria-hidden="true">{initials}</span>
        <span className="site-acct-name">{user.name}</span>
        <svg className="site-acct-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <div className="site-acct-panel" id="site-acct-panel">
        <p>
          <b>{user.name}</b>
          <small>{ROLE_NAME[user.role]}{user.email ? ` · ${user.email}` : ""}</small>
        </p>
        <button type="button" className="site-btn line" onClick={onLogout}>Sign out</button>
      </div>
    </div>
  );
}

// The one navigation bar used on every page. It changes with who is signed in.
export default function SiteNav() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem("user") || "null");
  const links = user ? BY_ROLE[user.role] || GUEST : GUEST;
  const hasBell = ["user", "pharmacy"].includes(user?.role);

  // Each new page starts at the top, and the mobile menu closes
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  // Escape closes the mobile menu
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const current = (l) =>
    l.end ? pathname === l.to : pathname === l.to || pathname.startsWith(`${l.to}/`) || (l.also || []).some((p) => pathname.startsWith(p));

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    localStorage.removeItem("myLocation"); // do not keep a location on a shared device
    navigate("/login");
  };

  return (
    <header className="site-bar">
      <div className={`site-bar-in${hasBell ? " has-bell" : ""}${links.length > 4 ? " wide" : ""}`}>
        <Link to="/" className="site-logo" aria-label="MedFinder home"><Logo size={36} /></Link>

        {hasBell && <div className="site-bell"><NotificationBell /></div>}

        <button
          type="button"
          className="site-burger"
          aria-label="Menu"
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen(!open)}
        >
          <span /><span /><span />
        </button>

        <nav id="site-menu" className={`site-menu${open ? " open" : ""}`} aria-label="Main">
          <ul>
            {links.map((l) => {
              const on = current(l);
              return (
                <li key={l.to}>
                  <Link to={l.to} className={on ? "active" : ""} aria-current={on ? "page" : undefined}>{l.label}</Link>
                </li>
              );
            })}
          </ul>
          <div className="site-actions">
            {user ? (
              <Account user={user} onLogout={logout} />
            ) : (
              <>
                <Link className="site-btn line" to="/login">Log in</Link>
                <Link className="site-btn solid" to="/register">Sign up</Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
