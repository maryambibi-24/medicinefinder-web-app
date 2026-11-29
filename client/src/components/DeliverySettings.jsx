import { useState } from "react";
import api from "../api";
import "./reserve.css";
import "./orders.css";

// Pharmacy dashboard: do you deliver, and what do you charge?
export default function DeliverySettings({ offersDelivery, deliveryFee }) {
  const [offers, setOffers] = useState(Boolean(offersDelivery));
  const [fee, setFee] = useState(String(deliveryFee ?? 0));
  const [saved, setSaved] = useState({ offers: Boolean(offersDelivery), fee: Number(deliveryFee ?? 0) });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  const feeNum = Number(fee);
  const validFee = fee.trim() !== "" && Number.isFinite(feeNum) && feeNum >= 0 && feeNum <= 5000;
  const changed = offers !== saved.offers || feeNum !== saved.fee;

  const save = async () => {
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const { data } = await api.put("/pharmacy/me/delivery", { offersDelivery: offers, deliveryFee: feeNum });
      setSaved({ offers: data.offers_delivery, fee: data.delivery_fee });
      setMsg({ type: "ok", text: data.offers_delivery ? "Saved. Customers can now order delivery from you." : "Saved. Delivery is turned off." });
    } catch (err) {
      setMsg({
        type: "err",
        text: !err.response
          ? "Cannot reach the server. Check that the backend is running."
          : (typeof err.response.data === "object" && err.response.data.error) || "Could not save. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dash-card" id="delivery">
      <h2>Delivery</h2>
      <p className="dash-sub">Turn this on to let customers order medicine for delivery. Payment is cash on delivery.</p>

      <label className="ord-toggle">
        <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} />
        We deliver
      </label>

      <label className="rsv-field" style={{ maxWidth: 260, marginTop: 8 }}>
        Delivery fee per order (Rs)
        <input type="number" min="0" max="5000" step="1" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} disabled={!offers} />
        <small>Enter 0 for free delivery.</small>
      </label>

      <div className="rsv-actions" style={{ marginTop: 12 }}>
        <button type="button" className="rsv-btn" onClick={save} disabled={busy || !changed || !validFee}>{busy ? "Saving…" : "Save"}</button>
        {msg.type === "ok" && <p className="geo-saved" role="status">{msg.text}</p>}
        {msg.type === "err" && <p className="rsv-error" role="alert">{msg.text}</p>}
      </div>
    </div>
  );
}
