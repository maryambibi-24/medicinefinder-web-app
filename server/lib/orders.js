// Shared by the order routes and the server's timer.
const db = require("../db");
const { orderEvent } = require("./notify");

// Cancels an order and puts its units back into stock, in one transaction.
// It only changes an order that is still in one of the "from" states, so stock is never returned twice.
// Returns true if it was cancelled, false if the order was already in another state.
async function cancelOrder({ id, by, reason, from, userId, pharmacyId, onlyDue }) {
  let conn;
  try {
    conn = await db.getConnection();
    await conn.beginTransaction();

    let sql = "UPDATE orders SET status = 'cancelled', cancelled_by = ?, cancel_reason = ? WHERE id = ? AND status IN (?)";
    const params = [by, reason || null, id, from];
    if (userId) { sql += " AND user_id = ?"; params.push(userId); }
    if (pharmacyId) { sql += " AND pharmacy_id = ?"; params.push(pharmacyId); }
    if (onlyDue) sql += " AND accept_by <= NOW()";

    const [result] = await conn.query(sql, params);
    if (!result.affectedRows) {
      await conn.rollback();
      return false;
    }
    await conn.query(
      "UPDATE stock s JOIN orders o ON o.stock_id = s.id SET s.quantity = s.quantity + o.quantity WHERE o.id = ?",
      [id]
    );
    await conn.query("INSERT INTO order_events (order_id, status, note) VALUES (?, 'cancelled', ?)", [id, reason || null]);
    await conn.commit();
    await orderEvent(id, "cancelled", { by, reason });
    return true;
  } catch (err) {
    if (conn) await conn.rollback();
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Moves an order one step forward (the pharmacy's buttons) and records it on the timeline.
//   extraSet / extraParams add more columns to change, for example the estimated arrival.
// Returns true if the order was in the "from" state and moved, false otherwise.
async function advanceOrder({ id, pharmacyId, from, to, extraSet = "", extraParams = [] }) {
  let conn;
  try {
    conn = await db.getConnection();
    await conn.beginTransaction();
    const [result] = await conn.query(
      `UPDATE orders SET status = ?${extraSet} WHERE id = ? AND pharmacy_id = ? AND status = ?`,
      [to, ...extraParams, id, pharmacyId, from]
    );
    if (!result.affectedRows) {
      await conn.rollback();
      return false;
    }
    await conn.query("INSERT INTO order_events (order_id, status) VALUES (?, ?)", [id, to]);
    await conn.commit();
    await orderEvent(id, to);
    return true;
  } catch (err) {
    if (conn) await conn.rollback();
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Orders the pharmacy never accepted in time are cancelled, and their stock returns
async function expireOrders() {
  const [due] = await db.query("SELECT id FROM orders WHERE status = 'placed' AND accept_by <= NOW() LIMIT 200");
  for (const o of due) {
    await cancelOrder({
      id: o.id, by: "system", reason: "The pharmacy did not answer in time", from: ["placed"], onlyDue: true,
    });
  }
  return due.length;
}

module.exports = { cancelOrder, advanceOrder, expireOrders };
