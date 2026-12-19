// Customer search: find medicines and see which approved pharmacies have them
const router = require("express").Router();
const db = require("../db");
const { auth } = require("../middleware/auth");
const { readLocation, distanceSql, toNum } = require("../geo");
const { split } = require("../lib/medicineInfo");

router.use(auth(["user"]));

const text = (v) => String(v ?? "").trim();
const likeOf = (q) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

const LOWEST = "MIN(CASE WHEN s.quantity > 0 THEN s.price END)"; // lowest in-stock price
const SORTS = {
  name: "m.name ASC, m.strength ASC",
  price: `(${LOWEST} IS NULL), ${LOWEST} ASC, m.name ASC`, // medicines nobody has in stock go last
  recent: "MAX(s.updated_at) DESC, m.name ASC",
};

// Medicine information is stored per generic name. A medicine uses the information whose key appears in its generic name
// (the longest key wins, so "amoxicillin + clavulanic acid" beats "amoxicillin").
const HAS_KEY = "LOCATE(ms.generic_key, LOWER(m.generic_name)) > 0";
const INFO_OF = (col) => `(SELECT mi.${col} FROM medicine_info mi
   WHERE LOCATE(mi.generic_key, LOWER(m.generic_name)) > 0
   ORDER BY CHAR_LENGTH(mi.generic_key) DESC LIMIT 1)`;

// Search medicines by brand name, generic name, or symptom (for example "fever" or "heartburn").
// Only pharmacies approved by the admin (is_verified = 1) are ever included.
router.get("/", async (req, res) => {
  const q = text(req.query.q).slice(0, 100);
  const city = text(req.query.city);
  const inStock = req.query.inStock === "1";
  const loc = readLocation(req.query); // the customer's position, or null
  const dist = loc ? distanceSql(loc) : null;
  // Nearest pharmacy that has it in stock; if none has it, the nearest one that lists it
  const nearest = dist ? `COALESCE(MIN(CASE WHEN s.quantity > 0 THEN ${dist} END), MIN(${dist}))` : "NULL";
  const order = req.query.sort === "nearest" && dist
    ? `(SUM(s.quantity > 0) = 0), (${nearest} IS NULL), ${nearest} ASC, m.name ASC`
    : SORTS[req.query.sort] || SORTS.name;

  const where = ["p.is_verified = 1"];
  const params = [];
  const selectParams = []; // values for the SELECT part come before the WHERE values
  let matchedSql = "NULL";
  if (q) {
    where.push(`(m.name LIKE ? OR m.generic_name LIKE ?
      OR EXISTS (SELECT 1 FROM medicine_symptoms ms WHERE ${HAS_KEY} AND ms.symptom LIKE ?))`);
    params.push(likeOf(q), likeOf(q), likeOf(q));
    // The symptom that matched, so the page can say "Helps with: fever"
    matchedSql = `(SELECT ms.symptom FROM medicine_symptoms ms
                    WHERE ${HAS_KEY} AND ms.symptom LIKE ?
                    ORDER BY CHAR_LENGTH(ms.symptom) LIMIT 1)`;
    selectParams.push(likeOf(q));
  }
  if (city) { where.push("p.city = ?"); params.push(city); }
  if (inStock) where.push("s.quantity > 0");
  // With a radius, only pharmacies inside it count. Pharmacies without a pin are left out.
  if (dist && loc.radius) where.push(`${dist} <= ${loc.radius}`);

  try {
    const [rows] = await db.query(
      `SELECT m.id, m.name, m.generic_name, m.form, m.strength,
              ${nearest} AS nearest_km,
              COUNT(*) AS pharmacy_count,
              SUM(s.quantity > 0) AS in_stock_count,
              ${LOWEST} AS min_price,
              MAX(s.updated_at) AS last_updated,
              ${matchedSql} AS matched_symptom,
              ${INFO_OF("uses")} AS uses,
              ${INFO_OF("side_effects")} AS side_effects
         FROM medicines m
         JOIN stock s ON s.medicine_id = m.id
         JOIN pharmacies p ON p.id = s.pharmacy_id
        WHERE ${where.join(" AND ")}
        GROUP BY m.id
        ORDER BY ${order}
        LIMIT 50`,
      [...selectParams, ...params]
    );
    res.json(rows.map((r) => ({
      ...r,
      side_effects: split(r.side_effects).slice(0, 3), // a short preview; the full list is on the medicine page
      pharmacy_count: Number(r.pharmacy_count),
      in_stock_count: Number(r.in_stock_count || 0),
      min_price: r.min_price === null ? null : Number(r.min_price),
      nearest_km: toNum(r.nearest_km, 2),
    })));
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

// Common symptoms to show as quick buttons. Only symptoms that have at least one medicine in stock at an approved pharmacy.
router.get("/symptoms", async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT ms.symptom, COUNT(DISTINCT m.id) AS medicines
         FROM medicine_symptoms ms
         JOIN medicines m ON LOCATE(ms.generic_key, LOWER(m.generic_name)) > 0
         JOIN stock s ON s.medicine_id = m.id AND s.quantity > 0
         JOIN pharmacies p ON p.id = s.pharmacy_id AND p.is_verified = 1
        GROUP BY ms.symptom
        ORDER BY medicines DESC, ms.symptom ASC
        LIMIT 24`
    );
    res.json(rows.map((r) => r.symptom));
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

// Cities where an approved pharmacy exists (for the city filter)
router.get("/cities", async (req, res) => {
  try {
    const [rows] = await db.query("SELECT DISTINCT city FROM pharmacies WHERE is_verified = 1 ORDER BY city");
    res.json(rows.map((r) => r.city));
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

// One medicine and the approved pharmacies that list it
router.get("/medicine/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid medicine" });
  const city = text(req.query.city);
  const loc = readLocation(req.query);
  const dist = loc ? distanceSql(loc) : null;
  const radiusSql = dist && loc.radius ? `AND ${dist} <= ${loc.radius}` : "";
  const byNearest = req.query.sort === "nearest" && dist ? `(${dist} IS NULL), ${dist} ASC, ` : "";

  try {
    const [meds] = await db.query(
      "SELECT id, name, generic_name, form, strength FROM medicines WHERE id = ?", [id]
    );
    if (!meds[0]) return res.status(404).json({ error: "Medicine not found" });

    const [rows] = await db.query(
      `SELECT s.id AS stock_id, s.price, s.quantity, s.updated_at,
              p.id AS pharmacy_id, p.name AS pharmacy_name, p.address, p.city,
              p.opening_time, p.closing_time, p.latitude, p.longitude, p.offers_delivery, p.delivery_fee, u.phone,
              ${dist || "NULL"} AS distance_km
         FROM stock s
         JOIN pharmacies p ON p.id = s.pharmacy_id
         JOIN users u ON u.id = p.user_id
        WHERE s.medicine_id = ? AND p.is_verified = 1 ${city ? "AND p.city = ?" : ""} ${radiusSql}
        ORDER BY (s.quantity = 0), ${byNearest}s.price ASC, p.name ASC`,
      city ? [id, city] : [id]
    );

    // Alternatives: other brands with the same active ingredient that are in stock
    // at approved pharmacies (same city when a city is chosen).
    // Same strength and form come first, then the cheapest.
    const med = meds[0];
    let alternatives = [];
    if (text(med.generic_name)) {
      const [alts] = await db.query(
        `SELECT m.id, m.name, m.generic_name, m.form, m.strength,
                COUNT(*) AS pharmacy_count,
                MIN(s.price) AS min_price,
                (m.form = ? AND m.strength = ?) AS same_pack,
                (m.form = ?) AS same_form
           FROM medicines m
           JOIN stock s ON s.medicine_id = m.id AND s.quantity > 0
           JOIN pharmacies p ON p.id = s.pharmacy_id AND p.is_verified = 1
          WHERE m.id <> ? AND LOWER(TRIM(m.generic_name)) = LOWER(TRIM(?)) ${city ? "AND p.city = ?" : ""} ${radiusSql}
          GROUP BY m.id
          ORDER BY same_pack DESC, same_form DESC, MIN(s.price) ASC, m.name ASC
          LIMIT 8`,
        [med.form, med.strength, med.form, id, med.generic_name, ...(city ? [city] : [])]
      );
      alternatives = alts.map((a) => ({
        id: a.id, name: a.name, generic_name: a.generic_name, form: a.form, strength: a.strength,
        pharmacy_count: Number(a.pharmacy_count),
        min_price: Number(a.min_price),
        same_pack: Number(a.same_pack) === 1,
        same_form: Number(a.same_form) === 1,
      }));
    }

    // General information: uses, symptoms it helps with, side effects
    let info = null;
    if (text(med.generic_name)) {
      const [infos] = await db.query(
        `SELECT generic_key, uses, side_effects, serious_effects, precautions, prescription
           FROM medicine_info
          WHERE LOCATE(generic_key, LOWER(?)) > 0
          ORDER BY CHAR_LENGTH(generic_key) DESC LIMIT 1`,
        [med.generic_name]
      );
      if (infos[0]) {
        const [syms] = await db.query(
          "SELECT symptom FROM medicine_symptoms WHERE generic_key = ? ORDER BY symptom", [infos[0].generic_key]
        );
        info = {
          uses: infos[0].uses,
          symptoms: syms.map((x) => x.symptom),
          side_effects: split(infos[0].side_effects),
          serious_effects: split(infos[0].serious_effects),
          precautions: split(infos[0].precautions),
          prescription: Number(infos[0].prescription) === 1,
        };
      }
    }

    res.json({
      medicine: med,
      info,
      pharmacies: rows.map((r) => ({
        ...r,
        price: Number(r.price),
        latitude: toNum(r.latitude, 6),
        longitude: toNum(r.longitude, 6),
        distance_km: toNum(r.distance_km, 2),
        offers_delivery: Number(r.offers_delivery) === 1,
        delivery_fee: Number(r.delivery_fee),
      })),
      alternatives,
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
