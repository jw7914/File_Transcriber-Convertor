const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const dataRootDir = process.env.DATA_ROOT_DIR || path.join("/tmp", "file_converter");
fs.mkdirSync(dataRootDir, { recursive: true });

const dbPath = path.join(dataRootDir, "transcriptions.sqlite");
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  db.run("PRAGMA foreign_keys = ON");

  db.run(`
    CREATE TABLE IF NOT EXISTS transcriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      language TEXT,
      model TEXT,
      task TEXT,
      source_file_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS saved_segments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transcription_id INTEGER NOT NULL,
      segment_index INTEGER,
      start REAL NOT NULL,
      end REAL NOT NULL,
      text TEXT NOT NULL,
      FOREIGN KEY(transcription_id) REFERENCES transcriptions(id) ON DELETE CASCADE
    )
  `);
});

module.exports = db;
