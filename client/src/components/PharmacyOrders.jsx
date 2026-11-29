import { useCallback, useState } from "react";
import api from "../api";
import Countdown from "./Countdown";
import usePoll from "../hooks/usePoll";
import { money } from "../utils";
import "./reserve.css";
import "./orders.css";

const LABEL = { placed: "New order", confirmed: "Preparing", out_for_delivery: "Out for delivery" };

// Pharmacy dashboard: delivery orders to accept, send and hand over
export default function PharmacyOrders() {
  const [state, setState] = useState({ orders: null, etas: [30], reasons: [], loadedAt: 0, error: "" });
  const [eta, setEta] = useState({});          // chosen arrival time per order
  const [asking, setAsking] = useState(null);  // order whose cancel panel is open
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/orders/pharmacy");
      setState({ orders: data.orders, etas: data.etas, reasons: data.reasons, loadedAt: Date.now(), error: "" });
    } catch {
      setState((s) => ({ ...s, error: "Could not load orders." }));
    }
  }, []);

  // New orders appear within 10 seconds
  usePoll(load, 10000);

  const act = async (id, action, body, doneText) => {
    setBusy(id);
    setNotice("");
    try {
      await api.post(`/orders/pharmacy/${id}/${action}`, body);
      setNotice(doneText);
    } catch (err) {
      setNotice((typeof err.response?.data === "object" && err.response.data.error) || "That did not work. Please try again.");
    } finally {
      setBusy(null);
      setAsking(null);
      load();
    }
  };

  const orders = state.orders || [];
  const fresh = orders.filter((o) => o.status === "placed").length;

  return (
    <div className="dash-card" id="orders">
      <h2>Delivery orders {fresh > 0 && <span className="dash-badge wait">{fresh} new</span>}</h2>
      <p className="dash-sub">
        Accept an order and tell the customer how long it will take, then mark it out for delivery and delivered.
        Customers pay you in cash. Ordered units are already taken out of your stock, and they return if the order is cancelled.
        An order nobody accepts within 30 minutes is cancelled automatically.
      </p>

      {state.error && <div className="dash-reason" role="alert">{state.error}</div>}
      {notice && <div className="rsv-notice" role="status">{notice}</div>}
      {!state.orders && !state.error && <p className="dash-note">Loading…</p>}
      {state.orders && orders.length === 0 && <p className="dash-note">No orders to handle right now. This list checks by itself.</p>}

      <div className="ord-rows">
        {orders.map((o) => (
          <div className="ord-row" key={o.id}>
            <div>
              <b className="big">{o.quantity} × {o.medicine_name} {o.strength}</b>{" "}
              <span className={`dash-badge ${o.status === "placed" ? "wait" : "ok"}`}>{LABEL[o.status]}</span>
              <p><b>{o.customer_name}</b> · <a href={`tel:${o.contact_phone}`}>{o.contact_phone}</a></p>
              <p>Deliver to: {o.delivery_address}</p>
              {o.note && <p>Note: {o.note}</p>}
              <p>Collect <b>{money(o.total)}</b> in cash ({money(o.unit_price * o.quantity)} medicine + {money(o.delivery_fee)} delivery)</p>
            </div>

            <div className="ord-act">
              {o.status === "placed" && (
                <>
                  <span className="rsv-label">Accept within <Countdown secondsLeft={o.accept_seconds} loadedAt={state.loadedAt} onDone={load} /></span>
                  <label>
                    Delivery will take
                    <select value={eta[o.id] || 30} onChange={(e) => setEta({ ...eta, [o.id]: Number(e.target.value) })}>
                      {state.etas.map((m) => <option key={m} value={m}>{m} minutes</option>)}
                    </select>
                  </label>
                  <button type="button" className="rsv-btn" disabled={busy === o.id} onClick={() => act(o.id, "accept", { etaMinutes: eta[o.id] || 30 }, "Order accepted. The customer can see the arrival time.")}>
                    Accept order
                  </button>
                </>
              )}
              {o.status === "confirmed" && (
                <>
                  <span className="rsv-label">Promised arrival in <Countdown secondsLeft={o.eta_seconds} loadedAt={state.loadedAt} doneText="due now" /></span>
                  <button type="button" className="rsv-btn" disabled={busy === o.id} onClick={() => act(o.id, "dispatch", {}, "Marked out for delivery.")}>Out for delivery</button>
                </>
              )}
              {o.status === "out_for_delivery" && (
                <>
                  <span className="rsv-label">Promised arrival in <Countdown secondsLeft={o.eta_seconds} loadedAt={state.loadedAt} doneText="due now" /></span>
                  <button type="button" className="rsv-btn" disabled={busy === o.id} onClick={() => act(o.id, "delivered", {}, "Marked as delivered.")}>Mark delivered</button>
                </>
              )}

              {asking === o.id ? (
                <>
                  <label>
                    Reason (the customer will see it)
                    <select value={reason} onChange={(e) => setReason(e.target.value)}>
                      <option value="">Choose a reason</option>
                      {state.reasons.map((r) => <option key={r}>{r}</option>)}
                    </select>
                  </label>
                  <div className="rsv-actions">
                    <button type="button" className="rsv-btn danger" disabled={!reason || busy === o.id} onClick={() => act(o.id, "cancel", { reason }, "Order cancelled. The units are back in your stock.")}>
                      Confirm cancel
                    </button>
                    <button type="button" className="rsv-btn ghost" onClick={() => setAsking(null)}>Keep it</button>
                  </div>
                </>
              ) : (
                <button type="button" className="rsv-btn ghost" onClick={() => { setReason(""); setAsking(o.id); }}>
                  {o.status === "placed" ? "Reject" : "Cancel"}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
