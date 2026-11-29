import "./orders.css";

const STEPS = [
  { key: "placed", label: "Order placed" },
  { key: "confirmed", label: "Accepted by the pharmacy" },
  { key: "out_for_delivery", label: "Out for delivery" },
  { key: "delivered", label: "Delivered" },
];

// "14:05", or "Mon 14:05" if it was not today
function when(at) {
  if (!at) return "";
  const d = new Date(at);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })} ${time}`;
}

// The steps of an order with the time each one happened.
// A cancelled order shows the steps it reached, then a red "Cancelled" step with the reason.
export default function OrderTracker({ status, events, cancelledBy, reason }) {
  const at = (key) => events.find((e) => e.status === key)?.at;

  if (status === "cancelled") {
    const reached = STEPS.filter((s) => at(s.key));
    const who = cancelledBy === "pharmacy" ? "the pharmacy" : cancelledBy === "system" ? "the system" : "you";
    return (
      <ol className="trk" aria-label="Order progress">
        {reached.map((s) => (
          <li className="done" key={s.key}><span className="dot" /><b>{s.label}</b><small>{when(at(s.key))}</small></li>
        ))}
        <li className="bad" aria-current="step">
          <span className="dot" />
          <b>Cancelled by {who}</b>
          <small>{when(at("cancelled"))}{reason ? ` · ${reason}` : ""}</small>
        </li>
      </ol>
    );
  }

  const current = STEPS.findIndex((s) => s.key === status);
  return (
    <ol className="trk" aria-label="Order progress">
      {STEPS.map((s, i) => {
        const state = status === "delivered" || i < current ? "done" : i === current ? "current" : "todo";
        return (
          <li className={state} key={s.key} aria-current={state === "current" ? "step" : undefined}>
            <span className="dot" />
            <b>{s.label}</b>
            {at(s.key) && <small>{when(at(s.key))}</small>}
          </li>
        );
      })}
    </ol>
  );
}
