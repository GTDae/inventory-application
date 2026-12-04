#! /usr/bin/env node
// Creates the tables and fills them with made up stock. Run it once for
// each database:
//
//   node db/populatedb.js <database-url>
const { Client } = require("pg");
const fs = require("node:fs");
const path = require("node:path");

const SCHEMA = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");

const SEED = `
INSERT INTO categories (name, description) VALUES
  ('Meat', 'Kept in the cold room. Count it every morning.'),
  ('Wood and charcoal', 'Stacked outside under the lean-to.'),
  ('Tools', 'Tongs, grids and everything else you hold.'),
  ('Sauces and spice', 'Shelf by the till.');

INSERT INTO items (name, description, price_cents, quantity, category_id) VALUES
  ('Boerewors, 1 kg', 'Coarse beef sausage in a coil.', 14999, 24, (SELECT id FROM categories WHERE name = 'Meat')),
  ('Lamb chops, 1 kg', 'Loin chops from the Karoo.', 23999, 12, (SELECT id FROM categories WHERE name = 'Meat')),
  ('Sosaties, pack of 6', 'Lamb and apricot skewers.', 11999, 0, (SELECT id FROM categories WHERE name = 'Meat')),
  ('Kameeldoring wood, 10 kg', 'Hard, slow burning wood.', 8999, 40, (SELECT id FROM categories WHERE name = 'Wood and charcoal')),
  ('Charcoal, 5 kg', 'Lumpwood charcoal.', 6499, 55, (SELECT id FROM categories WHERE name = 'Wood and charcoal')),
  ('Firelighters, box of 24', '', 2499, 3, (SELECT id FROM categories WHERE name = 'Wood and charcoal')),
  ('Braai tongs', 'Long stainless steel tongs.', 12999, 18, (SELECT id FROM categories WHERE name = 'Tools')),
  ('Folding grid', 'Hinged grid for chops and wors.', 19999, 7, (SELECT id FROM categories WHERE name = 'Tools')),
  ('Chutney, 470 g', 'Fruit chutney, original.', 4599, 30, (SELECT id FROM categories WHERE name = 'Sauces and spice')),
  ('Braai salt, 200 g', 'Coarse salt with coriander.', 3499, 4, (SELECT id FROM categories WHERE name = 'Sauces and spice'));
`;

async function run(connectionString, sql) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

const createTables = (connectionString) => run(connectionString, SCHEMA);
const populate = (connectionString) => run(connectionString, SCHEMA + SEED);

if (require.main === module) {
  const connectionString = process.argv[2] ?? process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("usage: node db/populatedb.js <database-url>");
    process.exit(1);
  }
  console.log("seeding...");
  populate(connectionString).then(
    () => console.log("done"),
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}

module.exports = { createTables, populate };
