import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import usePoll from "../hooks/usePoll";
import { ago } from "../utils";
import "./notify.css";

// The bell in the dashboard header: unread count, a list of updates, and optional browser pop-ups
export default function NotificationBell() {
  const navigate = useNavigate();
  const [data, setData] = useState({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState(() => ("Notification" in window ? Notification.permission : "unsupported"));
  const newest = useRef(null); // newest notification id already seen, so only new ones pop up
  const box = useRef(null);
  const button = useRef(null);

  const load = useCallback(async () => {
    try {
      const { data: next } = await api.get("/notifications");
      const top = next.items[0]?.id ?? 0;
      // A pop-up only when the tab is in the background and something new arrived
      if (newest.current !== null && top > newest.current && document.hidden && perm === "granted") {
        next.items
          .filter((n) => n.id > newest.current && !n.is_read)
          .slice(0, 3)
          .forEach((n) => {
            try { new Notification(n.title, { body: n.body }); } catch { /* some phones do not allow this */ }
          });
      }
      newest.current = Math.max(newest.current ?? 0, top);
      setData(next);
    } catch {
      /* keep showing the last list */
    }
  }, [perm]);

  usePoll(load, 15000);

  // Show the unread count in the browser tab title, for example "(2) MedFinder"
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s/, "");
    document.title = data.unread > 0 ? `(${data.unread}) ${base}` : base;
    return () => { document.title = base; };
  }, [data.unread]);

  // Close with Escape or a click outside
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    const onClick = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const openOne = async (n) => {
    setOpen(false);
    navigate(n.link);
    if (!n.is_read) {
      try { await api.post(`/notifications/${n.id}/read`); } catch { /* it will show as unread again */ }
      load();
    }
  };

  const readAll = async () => {
    try { await api.post("/notifications/read-all"); } catch { /* ignore */ }
    load();
  };

  const allow = () => Notification.requestPermission().then(setPerm);

  const label = data.unread > 0 ? `Notifications, ${data.unread} unread` : "Notifications";

  return (
    <div className="ntf" ref={box}>
      <button ref={button} type="button" className="ntf-btn" aria-label={label} aria-expanded={open} aria-controls="ntf-panel" onClick={() => setOpen(!open)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {data.unread > 0 && <span className="ntf-count" aria-hidden="true">{data.unread > 9 ? "9+" : data.unread}</span>}
      </button>

      {open && (
        <div className="ntf-panel" id="ntf-panel" role="region" aria-label="Notifications">
          <div className="ntf-top">
            <b>Notifications</b>
            {data.unread > 0 && <button type="button" className="ntf-link" onClick={readAll}>Mark all as read</button>}
          </div>

          {data.items.length === 0 ? (
            <p className="ntf-empty">Nothing yet. Updates about your reservations, orders and urgent requests appear here.</p>
          ) : (
            <ul className="ntf-list">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={`ntf-item${n.is_read ? "" : " unread"}`} onClick={() => openOne(n)}>
                    <b>{n.title}</b>
                    {n.body}
                    <br />
                    <small>{ago(n.created_at)}{n.is_read ? "" : " · unread"}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="ntf-foot">
            {perm === "default" && <button type="button" className="ntf-allow" onClick={allow}>Turn on pop-up alerts</button>}
            {perm === "denied" && <p>Pop-up alerts are blocked in this browser. You can allow them in the site settings.</p>}
            <p>Pop-ups appear only while MedFinder is open in a browser tab. The bell always shows everything.</p>
          </div>
        </div>
      )}
    </div>
  );
}
