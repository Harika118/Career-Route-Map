const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

// Use Render persistent storage when configured.
// Otherwise, use the existing local database.
const dbPath = process.env.DATABASE_PATH ||
    path.join(__dirname, "..", "career_route_map.db");

// Ensure the database directory exists.
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);

db.pragma("foreign_keys = ON");

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        education TEXT,
        field_of_study TEXT,
        experience_level TEXT,
        career_goal TEXT,
        skills TEXT,
        interests TEXT,
        career_preference TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
`);

console.log("Database connected successfully:", dbPath);

module.exports = db;
