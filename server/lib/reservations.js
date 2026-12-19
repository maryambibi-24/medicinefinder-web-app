// Shared by the reservation routes and the server's timer.
const db = require("../db");
const { reservationEvent } = require("./notify");

// Ends a reservation and puts the held units back into stock, in one transaction.
// It only changes a reservation that is still in one of the "from" states,
// so the same units can never be returned twice.
// Returns true if it was released, false if it was already in another state.
async function releaseReservation({ id, status, by, from, userId, pharmacyId, onlyDue }) {
  let conn;
  try {
    conn = await db.getConnection();
    await conn.beginTransaction();

    let sql = "UPDATE reservations SET status = ?, cancelled_by = ? WHERE id = ? AND status IN (?)";
    const params = [status, by, id, from];
    if (userId) { sql += " AND user_id = ?"; params.push(userId); }
    if (pharmacyId) { sql += " AND pharmacy_id = ?"; params.push(pharmacyId); }
    if (onlyDue) sql += " AND expires_at <= NOW()";

    const [result] = await conn.query(sql, params);
    if (!result.affectedRows) {
      await conn.rollback();
      return false;
    }
    await conn.query(
      "UPDATE stock s JOIN reservations r ON r.stock_id = s.id SET s.quantity = s.quantity + r.quantity WHERE r.id = ?",
      [id]
    );
    await conn.commit();
    await reservationEvent(id, status, by);
    return true;
  } catch (err) {
    if (conn) await conn.rollback();
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Expires the holds whose time ran out and returns their stock.
// Customers whose hold ends within 5 minutes get one reminder.
async function expireReservations() {
  try {
    const [soon] = await db.query(
      `SELECT id FROM reservations
        WHERE status = 'active' AND reminded = 0 AND expires_at > NOW() AND expires_at <= NOW() + INTERVAL 5 MINUTE LIMIT 200`
    );
    for (const r of soon) {
      // The flag is set first, so a reminder can never be sent twice
      const [flag] = await db.query("UPDATE reservations SET reminded = 1 WHERE id = ? AND reminded = 0", [r.id]);
      if (flag.affectedRows) await reservationEvent(r.id, "reminder");
    }
  } catch (err) {
    // A reminder problem must never stop expired holds from being released
    console.log("Reminder check failed:", err.code || err.message);
  }
  const [due] = await db.query("SELECT id FROM reservations WHERE status = 'active' AND expires_at <= NOW() LIMIT 200");
  for (const r of due) {
    await releaseReservation({ id: r.id, status: "expired", by: "system", from: ["active"], onlyDue: true });
  }
  return due.length;
}

module.exports = { releaseReservation, expireReservations };
