import { Link, Outlet } from "react-router-dom";
import Logo from "./Logo";
import SiteNav from "./SiteNav";
import "./auth.css"; // logo styles
import "./site.css";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/users", label: "Users" },
  { to: "/pharmacies", label: "Pharmacies" },
  { to: "/how-it-works", label: "How it works" },
];

// Frame for the public pages: navigation bar on top, footer at the bottom
export default function SiteLayout() {
  return (
    <div className="site">
      <SiteNav />

      <main><Outlet /></main>

      <footer className="site-foot">
        <div className="site-foot-in">
          <div>
            <Logo size={34} />
            <p>Find medicine at pharmacies near you.</p>
          </div>
          <ul>
            {LINKS.map((l) => <li key={l.to}><Link to={l.to}>{l.label}</Link></li>)}
            <li><Link to="/status">System status</Link></li>
          </ul>
          <p className="site-foot-help">
            Need help? <a href="mailto:support@medfinder.example">support@medfinder.example</a>
          </p>
        </div>
      </footer>
    </div>
  );
}
