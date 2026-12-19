// Saves the notifications people see in the bell. Every function here is safe to call from a route:
// a problem while saving a notification is logged and never breaks the reservation, order or request itself.
const db = require("../db");
const { distanceSql } = require("../geo");

const rs = (n) => `Rs ${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const mins = (m) => (m % 60 === 0 && m >= 60 ? (m === 60 ? "1 hour" : `${m / 60} hours`) : `${m} minutes`);
const log = (err) => console.log("Could not save a notification:", err.code || err.message);

async function notify(userId, { kind, title, body, link }) {
  try {
    await db.query(
      "INSERT INTO notifications (user_id, kind, title, body, link) VALUES (?, ?, ?, ?, ?)",
      [userId, kind, title.slice(0, 120), body.slice(0, 255), link]
    );
  } catch (err) {
    log(err);
  }
}

// ---------- Reservations ----------
async function reservationEvent(id, event, by) {
  try {
    const [[r]] = await db.query(
      `SELECT r.user_id, r.quantity, r.hold_minutes, m.name AS medicine, p.name AS pharmacy, p.user_id AS pharmacy_user
         FROM reservations r
         JOIN medicines m ON m.id = r.medicine_id
         JOIN pharmacies p ON p.id = r.pharmacy_id
        WHERE r.id = ?`,
      [id]
    );
    if (!r) return;
    const what = `${r.quantity} × ${r.medicine}`;
    const base = { kind: "reservation" };

    if (event === "placed") {
      await notify(r.pharmacy_user, { ...base, title: "New reservation", body: `A customer is holding ${what} for ${mins(r.hold_minutes)}.`, link: "/pharmacy" });
    } else if (event === "reminder") {
      await notify(r.user_id, { ...base, title: "Your hold ends soon", body: `Collect ${what} from ${r.pharmacy} within 5 minutes.`, link: "/reservations" });
    } else if (event === "expired") {
      await notify(r.user_id, { ...base, title: "Reservation expired", body: `Your hold on ${what} at ${r.pharmacy} ran out. The medicine went back on the shelf.`, link: "/reservations" });
    } else if (event === "cancelled" && by === "customer") {
      await notify(r.pharmacy_user, { ...base, title: "Reservation cancelled", body: `The customer cancelled the hold on ${what}. The units are back in your stock.`, link: "/pharmacy" });
    } else if (event === "cancelled" && by === "pharmacy") {
      await notify(r.user_id, { ...base, title: "Reservation cancelled", body: `${r.pharmacy} cancelled your hold on ${what}.`, link: "/reservations" });
    }
  } catch (err) {
    log(err);
  }
}

// ---------- Orders ----------
async function orderEvent(id, event, extra = {}) {
  try {
    const [[o]] = await db.query(
      `SELECT o.user_id, o.quantity, o.unit_price, o.delivery_fee,
              GREATEST(0, TIMESTAMPDIFF(MINUTE, NOW(), o.eta_at)) AS eta_min,
              m.name AS medicine, p.name AS pharmacy, p.user_id AS pharmacy_user
         FROM orders o
         JOIN medicines m ON m.id = o.medicine_id
         JOIN pharmacies p ON p.id = o.pharmacy_id
        WHERE o.id = ?`,
      [id]
    );
    if (!o) return;
    const what = `${o.quantity} × ${o.medicine}`;
    const total = rs(Number(o.unit_price) * o.quantity + Number(o.delivery_fee));
    const base = { kind: "order" };

    if (event === "placed") {
      await notify(o.pharmacy_user, { ...base, title: "New delivery order", body: `${what}, ${total} in cash. Accept it within 30 minutes.`, link: "/pharmacy" });
    } else if (event === "confirmed") {
      await notify(o.user_id, { ...base, title: "Order accepted", body: `${o.pharmacy} accepted ${what}. Estimated arrival: about ${o.eta_min} minutes.`, link: "/orders" });
    } else if (event === "out_for_delivery") {
      await notify(o.user_id, { ...base, title: "Your order is on the way", body: `${what} has left ${o.pharmacy}. Keep ${total} ready in cash.`, link: "/orders" });
    } else if (event === "delivered") {
      await notify(o.user_id, { ...base, title: "Order delivered", body: `${what} from ${o.pharmacy} was delivered. Thank you!`, link: "/orders" });
    } else if (event === "cancelled") {
      const why = extra.reason ? ` Reason: ${extra.reason}.` : "";
      if (extra.by === "customer") {
        await notify(o.pharmacy_user, { ...base, title: "Order cancelled", body: `The customer cancelled ${what}. The units are back in your stock.`, link: "/pharmacy" });
      } else if (extra.by === "pharmacy") {
        await notify(o.user_id, { ...base, title: "Order cancelled", body: `${o.pharmacy} cancelled ${what}.${why}`, link: "/orders" });
      } else {
        await notify(o.user_id, { ...base, title: "Order cancelled", body: `${o.pharmacy} did not answer in time, so ${what} was cancelled. Nothing is charged.`, link: "/orders" });
        await notify(o.pharmacy_user, { ...base, title: "Order missed", body: `${what} was cancelled because it was not accepted within 30 minutes.`, link: "/pharmacy" });
      }
    }
  } catch (err) {
    log(err);
  }
}

// ---------- Urgent requests ----------

// Tell every verified pharmacy inside the chosen distance that someone needs a medicine
async function urgentSent({ lat, lng, radius, medicine, quantity }) {
  try {
    await db.query(
      `INSERT INTO notifications (user_id, kind, title, body, link)
       SELECT p.user_id, 'urgent', 'Urgent request nearby', ?, '/pharmacy'
         FROM pharmacies p
        WHERE p.is_verified = 1 AND p.latitude IS NOT NULL AND ${distanceSql({ lat, lng })} <= ${Number(radius)}`,
      [`Someone nearby needs ${quantity} × ${medicine}. Tap Available or Not available on your dashboard.`.slice(0, 255)]
    );
  } catch (err) {
    log(err);
  }
}

// A pharmacy said it has the medicine
async function urgentAnswered(requestId, pharmacyId) {
  try {
    const [[r]] = await db.query(
      `SELECT r.user_id, r.medicine_name, p.name AS pharmacy
         FROM urgent_requests r, pharmacies p
        WHERE r.id = ? AND p.id = ?`,
      [requestId, pharmacyId]
    );
    if (!r) return;
    await notify(r.user_id, {
      kind: "urgent",
      title: "A pharmacy has your medicine",
      body: `${r.pharmacy} says it has ${r.medicine_name}. Open your request to see where it is.`,
      link: "/urgent",
    });
  } catch (err) {
    log(err);
  }
}

// Notifications older than 30 days are deleted
async function cleanOldNotifications() {
  await db.query("DELETE FROM notifications WHERE created_at < NOW() - INTERVAL 30 DAY LIMIT 500");
}

module.exports = { reservationEvent, orderEvent, urgentSent, urgentAnswered, cleanOldNotifications };
