import SiteNav from "./SiteNav";
import "./dash.css";

// Shared page frame for the customer, pharmacy and admin pages: the navigation bar, then the page
export default function DashShell({ children }) {
  return (
    <div className="dash">
      <SiteNav />
      <main className="dash-main">{children}</main>
    </div>
  );
}
