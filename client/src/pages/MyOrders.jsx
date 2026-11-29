import { useCallback, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import DashShell from "../components/DashShell";
import Countdown from "../components/Countdown";
import OrderTracker from "../components/OrderTracker";
import api from "../api";
import usePoll from "../hooks/usePoll";
import { ago, money } from "../utils";
import "./search.css";
import "../components/reserve.css";
import "../components/orders.css";

const ACTIVE = ["placed", "confirmed", "out_for_delivery"];
const LABEL = { placed: "Waiting for the pharmacy", confirmed: "Being prepared", out_for_delivery: "On the way", delivered: "Delivered", cancelled: "Cancelled" };
const BADGE = { placed: "wait", confirmed: "wait", out_for_delivery: "wait", delivered: "ok", cancelled: "no" };

// Customer page: follow my delivery orders step by step
export default function MyOrders() {
  const navigate = useNavigate();
  const [state, setState] = useState({ items: null, loadedAt: 0, error: "" });
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/orders/mine");
      setState({ items: data, loadedAt: Date.now(), error: "" });
    } catch (err) {
      if ([401, 403].includes(err.response?.status)) { localStorage.clear(); navigate("/login"); return; }
      setState((s) => ({ ...s, error: !err.response ? "Cannot reach the server. Check that the backend is running." : "Could not load your orders." }));
    }
  }, [navigate]);

  // The tracker updates by itself
  usePoll(load, 10000);

  const cancel = async (id) => {
    setBusy(id);
    setNotice("");
    try {
      await api.post(`/orders/${id}/cancel`);
      setNotice("Order cancelled. Nothing is charged.");
    } catch (err) {
      setNotice((typeof err.response?.data === "object" && err.response.data.error) || "Could not cancel. Please call the pharmacy.");
    } finally {
      setBusy(null);
      setAsking(null);
      load();
    }
  };

  const items = state.items || [];
  const active = items.filter((o) => ACTIVE.includes(o.status));
  const history = items.filter((o) => !ACTIVE.includes(o.status));

  // The line that tells the customer what is happening now
  const message = (o) => {
    if (o.status === "placed") {
      return (
        <div className="ord-msg">
          <span>Waiting for {o.pharmacy_name} to accept. If they do not answer, the order is cancelled automatically in</span>
          <Countdown secondsLeft={o.accept_seconds} loadedAt={state.loadedAt} onDone={load} />
        </div>
      );
    }
    if (o.status === "confirmed" || o.status === "out_for_delivery") {
      return (
        <div className="ord-msg">
          <span>{o.status === "confirmed" ? `${o.pharmacy_name} accepted your order and is preparing it.` : "Your order is on the way."} Estimated arrival in</span>
          <Countdown secondsLeft={o.eta_seconds ?? 0} loadedAt={state.loadedAt} doneText="any minute now" />
        </div>
      );
    }
    return null;
  };

  const details = (o) => (
    <div>
      <p className="ord-lines">
        <b>{o.quantity} × {o.medicine_name}</b> {o.strength} {o.form}<br />
        {money(o.unit_price * o.quantity)} medicine + {o.delivery_fee > 0 ? `${money(o.delivery_fee)} delivery` : "free delivery"} = <b>{money(o.total)}</b>
        {o.status !== "delivered" && <> (cash on delivery)</>}
        <br />
        Deliver to: {o.delivery_address}<br />
        Your phone: {o.contact_phone}
        {o.note && <><br />Note: {o.note}</>}
        <br />
        Pharmacy: {o.pharmacy_name}, {o.pharmacy_address}, {o.city}
        {o.pharmacy_phone && <> · <a href={`tel:${o.pharmacy_phone}`}>Call {o.pharmacy_phone}</a></>}
      </p>
    </div>
  );

  return (
    <DashShell tag="Customer">
      <Link className="srch-back" to="/dashboard">← Back to dashboard</Link>
      <h1>My orders</h1>
      <p className="dash-sub">Follow each delivery step by step. You pay the pharmacy in cash when the medicine arrives.</p>

      {state.error && <div className="srch-error" role="alert">{state.error}</div>}
      {notice && <div className="rsv-notice" role="status">{notice}</div>}
      {!state.items && !state.error && <p className="dash-sub">Loading…</p>}

      {state.items && active.length === 0 && (
        <div className="dash-card srch-empty">
          <b>You have no orders on the way.</b>
          <p className="dash-sub">Open a medicine and choose "Order delivery" at a pharmacy that delivers.</p>
          <Link className="dash-btn ghost" to="/search">Find medicine</Link>
        </div>
      )}

      <div className="srch-list">
        {active.map((o) => (
          <article className="ord-card" key={o.id}>
            <div className="ord-head">
              <div>
                <h2>Order #{o.id}</h2>
                <p>Placed {ago(o.created_at)}</p>
              </div>
              <span className={`dash-badge ${BADGE[o.status]}`}>{LABEL[o.status]}</span>
            </div>
            {message(o)}
            <div className="ord-body">
              <OrderTracker status={o.status} events={o.events} cancelledBy={o.cancelled_by} reason={o.cancel_reason} />
              {details(o)}
            </div>
            {o.status === "out_for_delivery" ? (
              <p className="ord-lines">It has left the pharmacy, so it can no longer be cancelled here. To change anything, call the pharmacy.</p>
            ) : asking === o.id ? (
              <div className="rsv-actions">
                <button type="button" className="rsv-btn danger" disabled={busy === o.id} onClick={() => cancel(o.id)}>{busy === o.id ? "Cancelling…" : "Yes, cancel order"}</button>
                <button type="button" className="rsv-btn ghost" onClick={() => setAsking(null)}>Keep it</button>
              </div>
            ) : (
              <div className="rsv-actions">
                <button type="button" className="rsv-btn ghost" onClick={() => setAsking(o.id)}>Cancel order</button>
              </div>
            )}
          </article>
        ))}
      </div>

      {history.length > 0 && (
        <>
          <h2>Past orders</h2>
          <div className="srch-list">
            {history.map((o) => (
              <article className={`ord-card ${o.status === "delivered" ? "done" : "bad"}`} key={o.id}>
                <div className="ord-head">
                  <div>
                    <h2>{o.quantity} × {o.medicine_name} <span>{o.strength}</span></h2>
                    <p>{o.pharmacy_name} · {ago(o.created_at)} · {money(o.total)}</p>
                  </div>
                  <span className={`dash-badge ${BADGE[o.status]}`}>{LABEL[o.status]}</span>
                </div>
                <details className="ord-hist">
                  <summary>View timeline</summary>
                  <OrderTracker status={o.status} events={o.events} cancelledBy={o.cancelled_by} reason={o.cancel_reason} />
                </details>
              </article>
            ))}
          </div>
        </>
      )}
    </DashShell>
  );
}
