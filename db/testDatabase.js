// Gives a test file an empty database of its own and removes it afterwards,
// so tests never touch the real inventory database.
const { Client } = require("pg");

// TEST_DATABASE_SERVER can point somewhere else. The default is the local
// server, connecting as whoever is running the tests.
const server = process.env.TEST_DATABASE_SERVER ?? "postgresql://localhost:5432";

async function admin(sql) {
  const client = new Client({ connectionString: `${server}/postgres` });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function createTestDatabase(name) {
  // Database names cannot be parameters, so this one is checked by hand.
  if (!/^[a-z_][a-z0-9_]*_test$/.test(name)) throw new Error(`refusing to touch a database called "${name}"`);
  await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin(`CREATE DATABASE ${name}`);
  return {
    connectionString: `${server}/${name}`,
    drop: () => admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
  };
}

module.exports = { createTestDatabase };
