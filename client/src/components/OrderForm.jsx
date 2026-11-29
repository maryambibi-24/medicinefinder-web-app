import { useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { money } from "../utils";
import "./reserve.css";
import "./orders.css";

const MAX_QTY = 20;

// Opens under a pharmacy that delivers: quantity, address and phone. Payment is cash on delivery.
// p is one pharmacy row from the medicine page.
export default function OrderForm({ p, medicineName, onClose, onOrdered }) {
  const max = Math.min(p.quantity, MAX_QTY);
  const saved = JSON.parse(localStorage.getItem("user") || "{}");
  const [form, setForm] = useState({ quantity: "1", address: "", phone: saved.phone || "", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const qty = Number(form.quantity);
  const validQty = Number.isInteger(qty) && qty >= 1 && qty <= max;
  const total = validQty ? qty * p.price + p.delivery_fee : null;

  const submit = async (e) => {
    e.preventDefault();
    if (!validQty) return setError(`Enter a quantity from 1 to ${max}.`);
    if (form.address.trim().length < 10) return setError("Enter your full delivery address, with the street and area.");
    if (!/^[0-9+\-\s()]{7,20}$/.test(form.phone.trim())) return setError("Enter a phone number the rider can call.");
    setBusy(true);
    setError("");
    try {
      await api.post("/orders", { stockId: p.stock_id, quantity: qty, address: form.address, phone: form.phone, note: form.note });
      setDone(true);
      onOrdered?.();
    } catch (err) {
      setError(!err.response
        ? "Cannot reach the server. Check that the backend is running."
        : (typeof err.response.data === "object" && err.response.data.error) || "Could not place the order. Please try again.");
      onOrdered?.(); // stock may have changed
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <section className="rsv-form rsv-done" role="status" aria-label="Order placed">
        <h3>Order placed: {qty} × {medicineName}</h3>
        <p>
          {p.pharmacy_name} will accept it shortly. If the pharmacy does not answer within 30 minutes, the order is cancelled
          automatically and nothing is charged. You pay {money(total)} in cash when it arrives.
        </p>
        <div className="rsv-actions">
          <Link className="rsv-btn" to="/orders">Track my order</Link>
          <button type="button" className="rsv-btn ghost" onClick={onClose}>Close</button>
        </div>
      </section>
    );
  }

  return (
    <form className="rsv-form" onSubmit={submit} aria-label={`Order delivery from ${p.pharmacy_name}`}>
      <h3>Order delivery from {p.pharmacy_name}</h3>
      <div className="rsv-fields">
        <label className="rsv-field" style={{ flex: "0 1 180px" }}>
          Quantity
          <input type="number" min="1" max={max} step="1" inputMode="numeric" value={form.quantity} onChange={set("quantity")} />
          <small>{p.quantity} in stock</small>
        </label>
        <label className="rsv-field">
          Phone the rider can call
          <input type="tel" value={form.phone} onChange={set("phone")} maxLength={20} autoComplete="tel" />
        </label>
      </div>
      <label className="rsv-field">
        Delivery address
        <textarea value={form.address} onChange={set("address")} maxLength={255} placeholder="House or shop number, street, area, city" autoComplete="street-address" />
      </label>
      <label className="rsv-field">
        Note for the pharmacy (optional)
        <input type="text" value={form.note} onChange={set("note")} maxLength={200} placeholder="e.g. Ring the bell twice" />
      </label>

      <p className="rsv-total">
        {validQty
          ? <>{money(qty * p.price)} medicine + {p.delivery_fee > 0 ? `${money(p.delivery_fee)} delivery` : "free delivery"} = <b>{money(total)}</b>, paid in cash on delivery</>
          : "Enter a quantity to see the total."}
      </p>
      <p className="rsv-note">
        The units are taken out of the pharmacy's stock for you. You can cancel until the pharmacy sends the order.
      </p>

      {error && <p className="rsv-error" role="alert">{error}</p>}

      <div className="rsv-actions">
        <button type="submit" className="rsv-btn" disabled={busy || !validQty}>{busy ? "Placing…" : "Place order"}</button>
        <button type="button" className="rsv-btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
