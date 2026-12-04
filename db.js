const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const DATA_DIR = path.resolve(__dirname, "..", "data");
const DB_PATH = path.resolve(DATA_DIR, "foodloop.db");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error("Failed to connect to SQLite database:", err.message);
  } else {
    console.log(`Connected to SQLite database at ${DB_PATH}`);
  }
});

/**
 * Runs an INSERT, UPDATE, or DELETE SQL statement as a Promise.
 */
function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) {
        reject(err);
      } else {
        resolve({ lastID: this.lastID, changes: this.changes });
      }
    });
  });
}

/**
 * Fetches a single row as a Promise.
 */
function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        reject(err);
      } else {
        resolve(row || null);
      }
    });
  });
}

/**
 * Fetches all matching rows as a Promise.
 */
function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
      } else {
        resolve(rows || []);
      }
    });
  });
}

let txQueue = Promise.resolve();

/**
 * Executes an async callback inside a serialized SQLite transaction.
 */
function withTransaction(work) {
  const run = async () => {
    await dbRun("BEGIN IMMEDIATE TRANSACTION");
    try {
      const result = await work();
      await dbRun("COMMIT");
      return result;
    } catch (err) {
      try {
        await dbRun("ROLLBACK");
      } catch {
        // Ignore rollback errors if connection already closed.
      }
      throw err;
    }
  };
  const next = txQueue.then(run, run);
  txQueue = next.catch(() => {});
  return next;
}

/**
 * Creates required tables if they do not already exist.
 */
async function initDatabase() {
  await dbRun("PRAGMA foreign_keys = ON");
  await dbRun("PRAGMA busy_timeout = 5000");

  await dbRun(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('donor', 'ngo', 'restaurant', 'admin')),
      organization_name TEXT DEFAULT '',
      contact_number TEXT DEFAULT '',
      location TEXT DEFAULT '',
      created_at TEXT NOT NULL
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS donations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ref_code TEXT NOT NULL UNIQUE,
      donor_user_id INTEGER,
      donor_name TEXT NOT NULL,
      food_name TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('Vegetarian', 'Non-Vegetarian', 'Snacks', 'Fruits')),
      quantity INTEGER NOT NULL CHECK(quantity >= 0),
      unit TEXT NOT NULL DEFAULT 'Servings',
      location TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      prep_datetime TEXT NOT NULL,
      expiry_datetime TEXT NOT NULL,
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Available' CHECK(status IN ('Available', 'Partially Claimed', 'Claimed', 'Expired')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (donor_user_id) REFERENCES users(id) ON DELETE SET NULL
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ref_code TEXT NOT NULL UNIQUE,
      ngo_user_id INTEGER,
      requester_name TEXT NOT NULL,
      organization_name TEXT DEFAULT '',
      contact_number TEXT NOT NULL,
      food_item TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('Vegetarian', 'Non-Vegetarian', 'Snacks', 'Fruits', 'Any')),
      required_quantity INTEGER NOT NULL CHECK(required_quantity > 0),
      unit TEXT NOT NULL DEFAULT 'Servings',
      people_count INTEGER NOT NULL CHECK(people_count >= 1),
      location TEXT NOT NULL,
      required_datetime TEXT NOT NULL,
      additional_info TEXT DEFAULT '',
      linked_donation_id INTEGER,
      linked_donation_ref TEXT,
      linked_donor_name TEXT,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Accepted', 'Rejected', 'Completed')),
      decision_note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      decided_at TEXT,
      completed_at TEXT,
      FOREIGN KEY (ngo_user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (linked_donation_id) REFERENCES donations(id) ON DELETE SET NULL
    )
  `);
}

module.exports = {
  db,
  DB_PATH,
  dbRun,
  dbGet,
  dbAll,
  withTransaction,
  initDatabase
};
