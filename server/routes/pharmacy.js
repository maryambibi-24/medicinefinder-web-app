// Pharmacy owner: see my own pharmacy and its verification status
const router = require("express").Router();
const db = require("../db");
const { auth } = require("../middleware/auth");
const { readPin, toNum } = require("../geo");

const STATUS = ["pending", "approved", "rejected"]; // matches is_verified 0, 1, 2

router.get("/me", auth(["pharmacy"]), async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT name, license_number, address, city, opening_time, closing_time, latitude, longitude,
              offers_delivery, delivery_fee, is_verified, rejection_reason, reviewed_at, created_at
         FROM pharmacies WHERE user_id = ?`,
      [req.user.id]
    );
    const p = rows[0];
    if (!p) return res.status(404).json({ error: "Pharmacy not found" });

    const { is_verified, ...rest } = p;
    res.json({
      ...rest,
      latitude: toNum(rest.latitude, 6),
      longitude: toNum(rest.longitude, 6),
      offers_delivery: Number(rest.offers_delivery) === 1,
      delivery_fee: Number(rest.delivery_fee),
      status: STATUS[Number(is_verified)] || "pending",
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

// Save or remove the pharmacy's map pin. Send { latitude: null, longitude: null } to remove it.
router.put("/me/location", auth(["pharmacy"]), async (req, res) => {
  const pin = readPin(req.body?.latitude, req.body?.longitude);
  if (!pin) return res.status(400).json({ error: "The map location is not valid. Place the pin again." });
  try {
    const [result] = await db.query(
      "UPDATE pharmacies SET latitude = ?, longitude = ? WHERE user_id = ?",
      [pin.latitude, pin.longitude, req.user.id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Pharmacy not found" });
    res.json(pin);
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

// Does this pharmacy deliver, and what does it charge? (a flat fee per order)
router.put("/me/delivery", auth(["pharmacy"]), async (req, res) => {
  const offers = req.body?.offersDelivery === true;
  const fee = Number(req.body?.deliveryFee);
  if (!Number.isFinite(fee) || fee < 0 || fee > 5000) {
    return res.status(400).json({ error: "Delivery fee must be a number from 0 to 5000" });
  }
  try {
    const [result] = await db.query(
      "UPDATE pharmacies SET offers_delivery = ?, delivery_fee = ? WHERE user_id = ?",
      [offers ? 1 : 0, Math.round(fee * 100) / 100, req.user.id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Pharmacy not found" });
    res.json({ offers_delivery: offers, delivery_fee: Math.round(fee * 100) / 100 });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
