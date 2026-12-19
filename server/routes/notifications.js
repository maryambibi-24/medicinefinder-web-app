// The notification bell: list my notifications and mark them as read.
// Any signed-in customer or pharmacy can use it, and each person sees only their own.
const router = require("express").Router();
const db = require("../db");
const { auth } = require("../middleware/auth");

router.get("/", auth(), async (req, res) => {
  try {
    const [[count]] = await db.query("SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0", [req.user.id]);
    const [items] = await db.query(
      "SELECT id, kind, title, body, link, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30",
      [req.user.id]
    );
    res.json({ unread: count.c, items: items.map((n) => ({ ...n, is_read: Number(n.is_read) === 1 })) });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/read-all", auth(), async (req, res) => {
  try {
    await db.query("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0", [req.user.id]);
    res.json({ message: "Done" });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/:id/read", auth(), async (req, res) => {
  try {
    await db.query("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?", [Number(req.params.id), req.user.id]);
    res.json({ message: "Done" });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
