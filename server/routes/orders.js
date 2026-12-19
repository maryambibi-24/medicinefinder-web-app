// Delivery orders. A customer orders one medicine from a pharmacy that delivers.
// The units are taken out of the pharmacy's stock right away. The pharmacy accepts, sends and delivers
// the order, and every step is written on a timeline the customer can follow. Payment is cash on delivery.
const router = require("express").Router();
const db = require("../db");
const { auth, verifiedPharmacy } = require("../middleware/auth");
const { cancelOrder, advanceOrder, expireOrders } = require("../lib/orders");
const { orderEvent } = require("../lib/notify");

const ACCEPT_MINUTES = 30;          // the pharmacy must accept within this time
const ETAS = [15, 30, 45, 60, 90];  // arrival estimates the pharmacy can pick
const MAX_QTY = 20;
const MAX_ACTIVE = 5;               // most unfinished orders one customer can have
const ACTIVE = ["placed", "confirmed", "out_for_delivery"];
const REASONS = [
  "Out of stock",
  "Cannot deliver to this address",
  "Pharmacy is closed",
  "Could not reach the customer",
  "Other",
];
const text = (v) => String(v ?? "").trim();

// An expected problem with a message for the person (not a crash)
class Refuse extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- Customer ----------

// Place an order
router.post("/", auth(["user"]), async (req, res) => {
  const stockId = Number(req.body.stockId);
  const quantity = Number(req.body.quantity);
  const address = text(req.body.address);
  const phone = text(req.body.phone);
  const note = text(req.body.note);

  if (!Number.isInteger(stockId) || stockId < 1) return res.status(400).json({ error: "Choose a medicine to order" });
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) {
    return res.status(400).json({ error: `Quantity must be a whole number from 1 to ${MAX_QTY}` });
  }
  if (address.length < 10 || address.length > 255) return res.status(400).json({ error: "Enter your full delivery address" });
  if (!/^[0-9+\-\s()]{7,20}$/.test(phone)) return res.status(400).json({ error: "Enter a phone number the rider can call" });
  if (note.length > 200) return res.status(400).json({ error: "The note is too long (200 characters at most)" });

  let conn;
  try {
    conn = await db.getConnection();
    await conn.beginTransaction();

    const [[mine]] = await conn.query(
      "SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND status IN (?)",
      [req.user.id, ACTIVE]
    );
    if (mine.c >= MAX_ACTIVE) {
      throw new Refuse(400, `You can have ${MAX_ACTIVE} unfinished orders at a time. Wait for one to arrive first.`);
    }

    // FOR UPDATE locks this stock row, so two people cannot take the last units together
    const [rows] = await conn.query(
      `SELECT s.id, s.price, s.quantity, s.pharmacy_id, s.medicine_id,
              p.is_verified, p.offers_delivery, p.delivery_fee
         FROM stock s JOIN pharmacies p ON p.id = s.pharmacy_id
        WHERE s.id = ? FOR UPDATE`,
      [stockId]
    );
    const item = rows[0];
    if (!item || Number(item.is_verified) !== 1) throw new Refuse(404, "This medicine is no longer listed.");
    if (Number(item.offers_delivery) !== 1) throw new Refuse(400, "This pharmacy does not deliver.");
    if (item.quantity < quantity) {
      throw new Refuse(409, item.quantity > 0 ? `Only ${item.quantity} left. Choose a smaller quantity.` : "Sorry, it just went out of stock.");
    }

    await conn.query("UPDATE stock SET quantity = quantity - ? WHERE id = ?", [quantity, stockId]);
    const [inserted] = await conn.query(
      `INSERT INTO orders
         (user_id, pharmacy_id, medicine_id, stock_id, quantity, unit_price, delivery_fee,
          delivery_address, contact_phone, note, accept_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW() + INTERVAL ${ACCEPT_MINUTES} MINUTE)`,
      [req.user.id, item.pharmacy_id, item.medicine_id, item.id, quantity, item.price, item.delivery_fee, address, phone, note || null]
    );
    await conn.query("INSERT INTO order_events (order_id, status) VALUES (?, 'placed')", [inserted.insertId]);

    await conn.commit();
    await orderEvent(inserted.insertId, "placed");
    res.status(201).json({ id: inserted.insertId, total: quantity * Number(item.price) + Number(item.delivery_fee) });
  } catch (err) {
    if (conn) await conn.rollback();
    if (err instanceof Refuse) return res.status(err.status).json({ error: err.message });
    console.log(err);
    res.status(500).json({ error: "Server error" });
  } finally {
    if (conn) conn.release();
  }
});

// My orders, each with its timeline
router.get("/mine", auth(["user"]), async (req, res) => {
  try {
    await expireOrders().catch((err) => console.log(err));
    const [orders] = await db.query(
      `SELECT o.id, o.status, o.quantity, o.unit_price, o.delivery_fee, o.delivery_address, o.contact_phone, o.note,
              o.cancelled_by, o.cancel_reason, o.created_at,
              GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), o.accept_by)) AS accept_seconds,
              GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), o.eta_at)) AS eta_seconds,
              m.name AS medicine_name, m.strength, m.form,
              p.name AS pharmacy_name, p.address AS pharmacy_address, p.city, u.phone AS pharmacy_phone
         FROM orders o
         JOIN medicines m ON m.id = o.medicine_id
         JOIN pharmacies p ON p.id = o.pharmacy_id
         JOIN users u ON u.id = p.user_id
        WHERE o.user_id = ?
        ORDER BY (o.status IN ('placed', 'confirmed', 'out_for_delivery')) DESC, o.created_at DESC
        LIMIT 30`,
      [req.user.id]
    );

    const ids = orders.map((o) => o.id);
    const [events] = ids.length
      ? await db.query("SELECT order_id, status, note, created_at FROM order_events WHERE order_id IN (?) ORDER BY id", [ids])
      : [[]];

    res.json(orders.map((o) => ({
      ...o,
      unit_price: Number(o.unit_price),
      delivery_fee: Number(o.delivery_fee),
      total: Number(o.unit_price) * o.quantity + Number(o.delivery_fee),
      accept_seconds: o.status === "placed" ? Number(o.accept_seconds) : 0,
      eta_seconds: ["confirmed", "out_for_delivery"].includes(o.status) ? Number(o.eta_seconds) : null,
      events: events.filter((e) => e.order_id === o.id).map((e) => ({ status: e.status, note: e.note, at: e.created_at })),
    })));
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

// Cancel my order. Possible until the pharmacy sends it.
router.post("/:id/cancel", auth(["user"]), async (req, res) => {
  try {
    const done = await cancelOrder({
      id: Number(req.params.id), by: "customer", reason: "Cancelled by the customer", from: ["placed", "confirmed"], userId: req.user.id,
    });
    if (!done) return res.status(409).json({ error: "This order can no longer be cancelled. Call the pharmacy." });
    res.json({ message: "Cancelled" });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

// ---------- Pharmacy ----------

// Orders that still need work
router.get("/pharmacy", auth(["pharmacy"]), verifiedPharmacy, async (req, res) => {
  try {
    await expireOrders().catch((err) => console.log(err));
    const [rows] = await db.query(
      `SELECT o.id, o.status, o.quantity, o.unit_price, o.delivery_fee, o.delivery_address, o.contact_phone, o.note, o.created_at,
              GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), o.accept_by)) AS accept_seconds,
              GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), o.eta_at)) AS eta_seconds,
              m.name AS medicine_name, m.strength, m.form, u.name AS customer_name
         FROM orders o
         JOIN medicines m ON m.id = o.medicine_id
         JOIN users u ON u.id = o.user_id
        WHERE o.pharmacy_id = ? AND o.status IN (?)
        ORDER BY (o.status = 'placed') DESC, o.created_at ASC
        LIMIT 100`,
      [req.pharmacyId, ACTIVE]
    );
    res.json({
      etas: ETAS,
      reasons: REASONS,
      orders: rows.map((o) => ({
        ...o,
        unit_price: Number(o.unit_price),
        delivery_fee: Number(o.delivery_fee),
        total: Number(o.unit_price) * o.quantity + Number(o.delivery_fee),
        accept_seconds: o.status === "placed" ? Number(o.accept_seconds) : 0,
        eta_seconds: o.status === "placed" ? null : Number(o.eta_seconds),
      })),
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

const stale = (res) => res.status(409).json({ error: "This order has changed. The list was refreshed." });

// Accept the order and say how long the delivery will take
router.post("/pharmacy/:id/accept", auth(["pharmacy"]), verifiedPharmacy, async (req, res) => {
  const eta = Number(req.body.etaMinutes);
  if (!ETAS.includes(eta)) return res.status(400).json({ error: "Choose how long the delivery will take" });
  try {
    const done = await advanceOrder({
      id: Number(req.params.id), pharmacyId: req.pharmacyId, from: "placed", to: "confirmed",
      extraSet: ", eta_at = NOW() + INTERVAL ? MINUTE", extraParams: [eta],
    });
    if (!done) return stale(res);
    res.json({ message: "Accepted" });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

// The order left the pharmacy
router.post("/pharmacy/:id/dispatch", auth(["pharmacy"]), verifiedPharmacy, async (req, res) => {
  try {
    const done = await advanceOrder({ id: Number(req.params.id), pharmacyId: req.pharmacyId, from: "confirmed", to: "out_for_delivery" });
    if (!done) return stale(res);
    res.json({ message: "Out for delivery" });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

// The customer received it and paid
router.post("/pharmacy/:id/delivered", auth(["pharmacy"]), verifiedPharmacy, async (req, res) => {
  try {
    const done = await advanceOrder({ id: Number(req.params.id), pharmacyId: req.pharmacyId, from: "out_for_delivery", to: "delivered" });
    if (!done) return stale(res);
    res.json({ message: "Delivered" });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

// Reject or cancel with a reason the customer will see. The units go back into stock.
router.post("/pharmacy/:id/cancel", auth(["pharmacy"]), verifiedPharmacy, async (req, res) => {
  const reason = text(req.body.reason);
  if (!REASONS.includes(reason)) return res.status(400).json({ error: "Choose a reason" });
  try {
    const done = await cancelOrder({
      id: Number(req.params.id), by: "pharmacy", reason, from: ACTIVE, pharmacyId: req.pharmacyId,
    });
    if (!done) return stale(res);
    res.json({ message: "Cancelled" });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
