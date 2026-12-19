-- =====================================================
-- MedFinder database
-- Run this file once to create the database, the tables
-- and the admin account. It is safe to run again: it
-- skips what exists and adds anything that is missing.
-- =====================================================

CREATE DATABASE IF NOT EXISTS medfinder
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE medfinder;

-- All accounts: medicine seekers, pharmacy owners and the admin
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  phone VARCHAR(20),
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('user','pharmacy','admin') NOT NULL DEFAULT 'user',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE users
  MODIFY role ENUM('user','pharmacy','admin') NOT NULL DEFAULT 'user';

-- Pharmacy details, one row per pharmacy owner
-- is_verified: 0 = waiting for review, 1 = approved, 2 = rejected
CREATE TABLE IF NOT EXISTS pharmacies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  license_number VARCHAR(60) NOT NULL UNIQUE,
  address VARCHAR(255) NOT NULL,
  city VARCHAR(80) NOT NULL,
  opening_time TIME NULL,
  closing_time TIME NULL,
  latitude DECIMAL(9,6) NULL,
  longitude DECIMAL(9,6) NULL,
  is_verified TINYINT(1) NOT NULL DEFAULT 0,
  rejection_reason VARCHAR(255) NULL,
  reviewed_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- For databases created by an older version: add the review columns if missing
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pharmacies' AND COLUMN_NAME = 'rejection_reason');
SET @q := IF(@c = 0, 'ALTER TABLE pharmacies ADD COLUMN rejection_reason VARCHAR(255) NULL', 'SELECT 1');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pharmacies' AND COLUMN_NAME = 'reviewed_at');
SET @q := IF(@c = 0, 'ALTER TABLE pharmacies ADD COLUMN reviewed_at TIMESTAMP NULL', 'SELECT 1');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- Map position of each pharmacy (used for "nearby" search). Stays empty until the pharmacy sets a pin.
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pharmacies' AND COLUMN_NAME = 'latitude');
SET @q := IF(@c = 0, 'ALTER TABLE pharmacies ADD COLUMN latitude DECIMAL(9,6) NULL, ADD COLUMN longitude DECIMAL(9,6) NULL', 'SELECT 1');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- Medicine catalog shared by all pharmacies (a medicine exists once here)
CREATE TABLE IF NOT EXISTS medicines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  generic_name VARCHAR(150) NULL,
  form VARCHAR(30) NOT NULL,
  strength VARCHAR(40) NOT NULL DEFAULT '',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_medicine (name, strength, form),
  INDEX idx_generic (generic_name)
);

-- Stock: which pharmacy has which medicine, at what price, and how many
CREATE TABLE IF NOT EXISTS stock (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pharmacy_id INT NOT NULL,
  medicine_id INT NOT NULL,
  price DECIMAL(10,2) NOT NULL DEFAULT 0,
  quantity INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pharmacy_medicine (pharmacy_id, medicine_id),
  INDEX idx_medicine (medicine_id),
  FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE,
  FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE
);

-- Reservations: medicine a customer holds for pickup for a short time
CREATE TABLE IF NOT EXISTS reservations (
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
);

-- Urgent requests: a customer asks pharmacies nearby, and each pharmacy answers
CREATE TABLE IF NOT EXISTS urgent_requests (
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
);

CREATE TABLE IF NOT EXISTS urgent_replies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  pharmacy_id INT NOT NULL,
  answer ENUM('available','not_available') NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reply (request_id, pharmacy_id),
  FOREIGN KEY (request_id) REFERENCES urgent_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE
);

-- Delivery settings of each pharmacy
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pharmacies' AND COLUMN_NAME = 'offers_delivery');
SET @q := IF(@c = 0, 'ALTER TABLE pharmacies ADD COLUMN offers_delivery TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pharmacies' AND COLUMN_NAME = 'delivery_fee');
SET @q := IF(@c = 0, 'ALTER TABLE pharmacies ADD COLUMN delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- Delivery orders and the timeline that tracks each one
CREATE TABLE IF NOT EXISTS orders (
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
);

CREATE TABLE IF NOT EXISTS order_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  status ENUM('placed','confirmed','out_for_delivery','delivered','cancelled') NOT NULL,
  note VARCHAR(150) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ev_order (order_id),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

-- Reminder flag for reservations created before notifications existed
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reservations' AND COLUMN_NAME = 'reminded');
SET @q := IF(@c = 0, 'ALTER TABLE reservations ADD COLUMN reminded TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- Notifications shown in the bell (reservations, urgent requests, orders)
CREATE TABLE IF NOT EXISTS notifications (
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
);

-- Medicine information (uses, symptoms, side effects). Filled automatically when the server starts.
CREATE TABLE IF NOT EXISTS medicine_info (
  id INT AUTO_INCREMENT PRIMARY KEY,
  generic_key VARCHAR(150) NOT NULL,
  uses VARCHAR(255) NOT NULL,
  side_effects TEXT NOT NULL,
  serious_effects TEXT NOT NULL,
  precautions TEXT NOT NULL,
  prescription TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_info_key (generic_key)
);

CREATE TABLE IF NOT EXISTS medicine_symptoms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  generic_key VARCHAR(150) NOT NULL,
  symptom VARCHAR(80) NOT NULL,
  UNIQUE KEY uq_key_symptom (generic_key, symptom),
  INDEX idx_symptom (symptom)
);

-- A few common medicines so the suggestions list is not empty (sample data)
INSERT IGNORE INTO medicines (name, generic_name, form, strength) VALUES
  ('Panadol',   'Paracetamol',                 'Tablet',  '500 mg'),
  ('Calpol',    'Paracetamol',                 'Syrup',   '120 mg/5 ml'),
  ('Brufen',    'Ibuprofen',                   'Tablet',  '400 mg'),
  ('Disprin',   'Aspirin',                     'Tablet',  '300 mg'),
  ('Augmentin', 'Amoxicillin + clavulanic acid', 'Tablet', '625 mg'),
  ('Flagyl',    'Metronidazole',               'Tablet',  '400 mg'),
  ('Zyrtec',    'Cetirizine',                  'Tablet',  '10 mg'),
  ('Risek',     'Omeprazole',                  'Capsule', '20 mg');

-- Admin account (reviews pharmacies inside the app)
--   email:    admin@medfinder.com
--   password: Admin12345   <- change it, see server/hash-password.js
INSERT INTO users (name, email, password_hash, role)
VALUES ('Administrator', 'admin@medfinder.com',
        '$2b$10$cN2.cxc5jdcYOxDiOpt7XOecqOgUohBDswUf/eFDNHuIuXOdrbLjG', 'admin')
ON DUPLICATE KEY UPDATE role = 'admin';
