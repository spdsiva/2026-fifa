'use strict';

/**
 * db.js — MySQL connection pool + tiny async query helpers.
 *
 * Replaces the previous better-sqlite3 (native, synchronous) layer so the app
 * can run on shared hosting (e.g. Hostinger) where native modules can't be built.
 *
 * Exposes a small promise-based API:
 *   all(sql, params)   → array of rows           (SELECT many)
 *   get(sql, params)   → first row or undefined  (SELECT one)
 *   run(sql, params)   → result { affectedRows, insertId } (INSERT/UPDATE/DELETE)
 *   withTransaction(fn)→ runs fn(conn) inside a transaction
 *   initDb()           → creates tables if they don't exist
 */

const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host:               process.env.DB_HOST     || 'localhost',
  port:        Number(process.env.DB_PORT)    || 3306,
  user:               process.env.DB_USER     || 'root',
  password:           process.env.DB_PASSWORD || '',
  database:           process.env.DB_NAME     || 'worldcup',
  waitForConnections: true,
  connectionLimit:    10,
  queueLimit:         0,
  charset:            'utf8mb4',
});

async function all(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

async function get(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows[0];
}

async function run(sql, params = []) {
  const [result] = await pool.query(sql, params);
  return result; // { affectedRows, insertId, ... }
}

async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tournaments (
      id          VARCHAR(255) PRIMARY KEY,
      name        VARCHAR(255) NOT NULL,
      description TEXT,
      created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS matches (
      id            VARCHAR(255) PRIMARY KEY,
      tournament_id VARCHAR(255) NOT NULL DEFAULT 'default',
      home_team     VARCHAR(255) NOT NULL,
      away_team     VARCHAR(255) NOT NULL,
      match_date    VARCHAR(40)  NOT NULL,
      venue         VARCHAR(255) DEFAULT '',
      grp           VARCHAR(40)  DEFAULT '',
      actual_home   INT,
      actual_away   INT,
      actual_winner VARCHAR(255),
      status        VARCHAR(20)  NOT NULL DEFAULT 'open',
      pinned        TINYINT(1)   NOT NULL DEFAULT 0,
      source        VARCHAR(40)  DEFAULT 'manual',
      created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS predictions (
      id           INT AUTO_INCREMENT PRIMARY KEY,
      match_id     VARCHAR(255) NOT NULL,
      user_name    VARCHAR(255) NOT NULL,
      user_phone   VARCHAR(20)  NOT NULL,
      home_team    VARCHAR(255) NOT NULL,
      away_team    VARCHAR(255) NOT NULL,
      pred_home    INT NOT NULL,
      pred_away    INT NOT NULL,
      pred_winner  VARCHAR(255) NOT NULL,
      submitted_at VARCHAR(40),
      points       INT DEFAULT NULL,
      UNIQUE KEY uniq_match_phone (match_id, user_phone)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS announcements (
      id         VARCHAR(255) PRIMARY KEY,
      type       VARCHAR(40)  NOT NULL DEFAULT 'announce',
      title      VARCHAR(255) NOT NULL DEFAULT '',
      body       TEXT         NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS leaderboard (
      id              INT AUTO_INCREMENT PRIMARY KEY,
      tournament_id   VARCHAR(255) NOT NULL,
      user_name       VARCHAR(255) NOT NULL,
      user_phone      VARCHAR(20)  NOT NULL,
      points          INT DEFAULT 0,
      exact_scores    INT DEFAULT 0,
      correct_winners INT DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // Migrations: add columns that may not exist in older installs
  await pool.query('ALTER TABLE matches ADD COLUMN pinned TINYINT(1) NOT NULL DEFAULT 0')
    .catch(e => { if (e.code !== 'ER_DUP_FIELDNAME') throw e; });
}

module.exports = { pool, all, get, run, withTransaction, initDb };
