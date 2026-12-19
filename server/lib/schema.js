// Creates the tables and columns for reservations, urgent requests, delivery orders and notifications when the server starts.
// It skips any that already exist, so no manual SQL is needed.
const db = require("../db");

const RESERVATIONS = `CREATE TABLE IF NOT EXISTS reservations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  pharmacy_id INT NOT NULL,
  medicine_id INT NOT NULL,
  stock_id INT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  hold_minutes INT NOT NULL,
  expires_at DATETIME NOT NULL,
  reminded TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('active','collected','cancelled','expired') NOT NULL DEFAULT 'active',
  cancelled_by ENUM('customer','pharmacy','system') NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_res_user (user_id, status),
  INDEX idx_res_pharmacy (pharmacy_id, status),
  INDEX idx_res_expiry (status, expires_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE,
  FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE,
  FOREIGN KEY (stock_id) REFERENCES stock(id) ON DELETE SET NULL
)`;

const URGENT_REQUESTS = `CREATE TABLE IF NOT EXISTS urgent_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  medicine_name VARCHAR(150) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  radius_km INT NOT NULL,
  latitude DECIMAL(9,6) NULL,
  longitude DECIMAL(9,6) NULL,
  notified_count INT NOT NULL DEFAULT 0,
  status ENUM('open','closed','expired') NOT NULL DEFAULT 'open',
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_urg_user (user_id, status),
  INDEX idx_urg_open (status, expires_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)`;

const URGENT_REPLIES = `CREATE TABLE IF NOT EXISTS urgent_replies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  pharmacy_id INT NOT NULL,
  answer ENUM('available','not_available') NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reply (request_id, pharmacy_id),
  FOREIGN KEY (request_id) REFERENCES urgent_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE
)`;

const ORDERS = `CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  pharmacy_id INT NOT NULL,
  medicine_id INT NOT NULL,
  stock_id INT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 0,
  delivery_address VARCHAR(255) NOT NULL,
  contact_phone VARCHAR(25) NOT NULL,
  note VARCHAR(200) NULL,
  status ENUM('placed','confirmed','out_for_delivery','delivered','cancelled') NOT NULL DEFAULT 'placed',
  cancelled_by ENUM('customer','pharmacy','system') NULL,
  cancel_reason VARCHAR(150) NULL,
  accept_by DATETIME NOT NULL,
  eta_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_ord_user (user_id, status),
  INDEX idx_ord_pharmacy (pharmacy_id, status),
  INDEX idx_ord_accept (status, accept_by),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE,
  FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE,
  FOREIGN KEY (stock_id) REFERENCES stock(id) ON DELETE SET NULL
)`;

const ORDER_EVENTS = `CREATE TABLE IF NOT EXISTS order_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  status ENUM('placed','confirmed','out_for_delivery','delivered','cancelled') NOT NULL,
  note VARCHAR(150) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ev_order (order_id),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
)`;

// Delivery settings of each pharmacy: [column, definition]
const PHARMACY_COLUMNS = [
  ["offers_delivery", "TINYINT(1) NOT NULL DEFAULT 0"],
  ["delivery_fee", "DECIMAL(10,2) NOT NULL DEFAULT 0"],
];

const NOTIFICATIONS = `CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  kind ENUM('reservation','urgent','order') NOT NULL,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(255) NOT NULL,
  link VARCHAR(100) NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ntf_user (user_id, is_read, id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)`;

async function ensureSchema() {
  const [cols] = await db.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pharmacies'`
  );
  const have = cols.map((c) => c.COLUMN_NAME);
  for (const [name, def] of PHARMACY_COLUMNS) {
    if (!have.includes(name)) {
      await db.query(`ALTER TABLE pharmacies ADD COLUMN ${name} ${def}`);
      console.log(`Added pharmacies.${name}`);
    }
  }
  // Order matters: a table must come after the tables it points at
  const tables = [
    ["reservations", RESERVATIONS],
    ["urgent_requests", URGENT_REQUESTS],
    ["urgent_replies", URGENT_REPLIES],
    ["orders", ORDERS],
    ["order_events", ORDER_EVENTS],
    ["notifications", NOTIFICATIONS],
  ];
  for (const [name, sql] of tables) {
    try {
      await db.query(sql);
    } catch (err) {
      console.log(`Could not create the ${name} table:`, err.code || err.message);
      throw err;
    }
  }
  await ensureReminderColumn();
}

// Older databases: add the "reminder sent" flag to reservations
async function ensureReminderColumn() {
  const [rows] = await db.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reservations' AND COLUMN_NAME = 'reminded'`
  );
  if (!rows.length) {
    await db.query("ALTER TABLE reservations ADD COLUMN reminded TINYINT(1) NOT NULL DEFAULT 0");
    console.log("Added reservations.reminded");
  }
}

module.exports = { ensureSchema, ensureReminderColumn };
