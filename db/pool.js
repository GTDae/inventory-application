// One pool of database connections for the whole app.
const { Pool } = require("pg");

function createPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Copy .env.sample to .env and fill it in.");
  }
  return new Pool({ connectionString });
}

module.exports = { createPool };
