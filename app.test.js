// These tests need the local PostgreSQL server to be running. They make a
// database of their own, use it and drop it.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("./app.js");
const { createPool } = require("./db/pool");
const { makeQueries } = require("./db/queries");
const { populate } = require("./db/populatedb");
const { createTestDatabase } = require("./db/testDatabase");
const { toCents } = require("./controllers/itemController");

const PASSWORD = "test-only-password";

let database;
let pool;
let db;
let server;
let base;
const serverErrors = [];

before(async () => {
  database = await createTestDatabase("inventory_application_test");
  pool = createPool(database.connectionString);
  db = makeQueries(pool);
  server = createApp({ pool, adminPassword: PASSWORD, log: (error) => serverErrors.push(error) }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await pool.end();
  await database.drop();
});

// Fresh tables with the seed stock for every test.
beforeEach(async () => {
  serverErrors.length = 0;
  await pool.query("DROP TABLE IF EXISTS items, categories");
  await populate(database.connectionString);
});

const get = (path) => fetch(base + path);
const page = async (path) => (await get(path)).text();
const post = (path, fields = {}) =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
    redirect: "manual",
  });
const idOf = async (table, name) => (await pool.query(`SELECT id FROM ${table} WHERE name = $1`, [name])).rows[0]?.id;
const tongs = { name: "Braai tongs", description: "Long stainless steel tongs.", price: "129.99", quantity: "18" };

// ---------- read ----------

test("the home page lists every category with its counts, and totals for the stockroom", async () => {
  const html = await page("/");
  for (const name of ["Meat", "Wood and charcoal", "Tools", "Sauces and spice"]) assert.ok(html.includes(`>${name}</a>`), name);
  assert.ok(html.includes("3 items, 36 units")); // Meat: 24 + 12 + 0
  assert.match(html, /<dt>Items<\/dt><dd>10<\/dd>/);
  assert.match(html, /<dt>Units on hand<\/dt><dd>193<\/dd>/);
  assert.match(html, /<dt>Low or out<\/dt><dd>3<\/dd>/); // sosaties 0, firelighters 3, salt 4
});

test("the stock value is the sum of price times quantity", async () => {
  const { rows } = await pool.query("SELECT SUM(quantity * price_cents)::int AS cents FROM items");
  assert.equal((await db.getSummary()).valueCents, rows[0].cents);
  // Added up by hand from the seed data: 24 x 149.99 + 12 x 239.99 + ... = R18 988.07
  assert.equal(rows[0].cents, 1898807);
});

test("a category page lists only that category's items", async () => {
  const html = await page(`/categories/${await idOf("categories", "Tools")}`);
  assert.ok(html.includes("Braai tongs"));
  assert.ok(html.includes("Folding grid"));
  assert.ok(!html.includes("Boerewors"));
});

test("an item page shows its details, with the price in rand", async () => {
  const html = await page(`/items/${await idOf("items", "Braai tongs")}`);
  assert.match(html, /<h1>Braai tongs<\/h1>/);
  assert.match(html, /R\s?129,99/);
  assert.ok(html.includes(">Tools</a>"));
  assert.ok(html.includes("In stock"));
});

test("stock status is a word: out of stock, low stock or in stock", async () => {
  const html = await page("/items");
  assert.equal(html.match(/Out of stock/g).length, 1);
  assert.equal(html.match(/Low stock/g).length, 2);
  assert.equal(html.match(/class="status ok">In stock</g).length, 7);
});

test("things that do not exist are 404 pages, whatever the id looks like", async () => {
  for (const path of ["/categories/999", "/categories/abc", "/items/999", "/items/1.5", "/items/99999999999", "/items/999/edit", "/categories/999/delete", "/nope"]) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.equal(serverErrors.length, 0);
});

// ---------- create ----------

test("creating a category redirects to its new page", async () => {
  const response = await post("/categories/new", { name: "  Drinks  ", description: "Fridge by the door." });
  assert.equal(response.status, 302);
  const id = await idOf("categories", "Drinks");
  assert.equal(response.headers.get("location"), `/categories/${id}`);
  assert.ok((await page("/")).includes("0 items, 0 units"));
});

test("a category needs a name, and the name must not be taken, whatever the capitals", async () => {
  const empty = await post("/categories/new", { name: "   ", description: "" });
  assert.equal(empty.status, 400);
  assert.ok((await empty.text()).includes("Give the category a name."));

  const taken = await post("/categories/new", { name: "MEAT", description: "" });
  assert.equal(taken.status, 400);
  assert.ok((await taken.text()).includes("There is already a category with that name."));
  assert.equal((await db.getCategories()).length, 4);
});

test("creating an item stores the price as cents and redirects to the item", async () => {
  const categoryId = await idOf("categories", "Tools");
  const response = await post("/items/new", { name: "Skewers", description: "", price: "45,5", quantity: "20", categoryId });
  assert.equal(response.status, 302);
  const item = await db.getItem(await idOf("items", "Skewers"));
  assert.equal(item.priceCents, 4550);
  assert.equal(item.quantity, 20);
  assert.equal(item.categoryName, "Tools");
});

test("the price in rand becomes a whole number of cents", () => {
  assert.equal(toCents("149.99"), 14999);
  assert.equal(toCents("150"), 15000);
  assert.equal(toCents("0,5"), 50);
  assert.equal(toCents("19.9"), 1990);
});

test("an invalid item is refused with a reason for each problem, and what was typed is kept", async () => {
  const response = await post("/items/new", { name: "", description: "x".repeat(501), price: "lots", quantity: "-1", categoryId: "" });
  assert.equal(response.status, 400);
  const html = await response.text();
  for (const message of ["Give the item a name.", "A description can be up to 500 characters.", "Give the price in rand, like 149.99.", "Quantity must be a whole number, 0 or more.", "Choose a category."]) {
    assert.ok(html.includes(message), message);
  }
  assert.ok(html.includes('value="lots"'));
  assert.equal((await db.getItems()).length, 10);
});

test("an item cannot be put in a category that does not exist", async () => {
  const response = await post("/items/new", { ...tongs, name: "Ghost", categoryId: "999" });
  assert.equal(response.status, 400);
  assert.ok((await response.text()).includes("That category does not exist any more."));
  assert.equal(await idOf("items", "Ghost"), undefined);
});

test("the new item form preselects the category it was opened from", async () => {
  const id = await idOf("categories", "Tools");
  assert.match(await page(`/items/new?category=${id}`), new RegExp(`<option value="${id}" selected>Tools</option>`));
});

// ---------- update ----------

test("updating an item needs the admin password", async () => {
  const id = await idOf("items", "Braai tongs");
  const categoryId = await idOf("categories", "Tools");
  const fields = { ...tongs, quantity: "5", categoryId };

  const wrong = await post(`/items/${id}/edit`, { ...fields, adminPassword: "guess" });
  assert.equal(wrong.status, 403);
  assert.ok((await wrong.text()).includes("That admin password is not right."));
  assert.equal((await db.getItem(id)).quantity, 18);

  const missing = await post(`/items/${id}/edit`, fields);
  assert.equal(missing.status, 403);

  const right = await post(`/items/${id}/edit`, { ...fields, adminPassword: PASSWORD });
  assert.equal(right.status, 302);
  assert.equal((await db.getItem(id)).quantity, 5);
});

test("the edit form is filled in, and an item can be moved to another category", async () => {
  const id = await idOf("items", "Braai tongs");
  const form = await page(`/items/${id}/edit`);
  assert.ok(form.includes('value="Braai tongs"'));
  assert.ok(form.includes('value="129.99"'));
  assert.ok(form.includes('name="adminPassword"'));

  const meat = await idOf("categories", "Meat");
  await post(`/items/${id}/edit`, { ...tongs, categoryId: meat, adminPassword: PASSWORD });
  assert.equal((await db.getItem(id)).categoryName, "Meat");
});

test("updating a category needs the password, and cannot take another category's name", async () => {
  const id = await idOf("categories", "Tools");
  assert.equal((await post(`/categories/${id}/edit`, { name: "Gear", description: "" })).status, 403);
  assert.equal((await db.getCategory(id)).name, "Tools");

  const taken = await post(`/categories/${id}/edit`, { name: "meat", description: "", adminPassword: PASSWORD });
  assert.equal(taken.status, 400);

  const ok = await post(`/categories/${id}/edit`, { name: "Gear", description: "Everything you hold.", adminPassword: PASSWORD });
  assert.equal(ok.status, 302);
  assert.deepEqual(await db.getCategory(id), { id, name: "Gear", description: "Everything you hold." });
});

test("a category can keep its own name when only the description changes", async () => {
  const id = await idOf("categories", "Tools");
  const response = await post(`/categories/${id}/edit`, { name: "Tools", description: "New words.", adminPassword: PASSWORD });
  assert.equal(response.status, 302);
});

// ---------- delete ----------

test("deleting an item needs the password, then removes it and returns to its category", async () => {
  const id = await idOf("items", "Braai tongs");
  const categoryId = await idOf("categories", "Tools");
  assert.match(await page(`/items/${id}/delete`), /Delete <strong>Braai tongs<\/strong>/);

  assert.equal((await post(`/items/${id}/delete`, { adminPassword: "guess" })).status, 403);
  assert.ok(await db.getItem(id));

  const response = await post(`/items/${id}/delete`, { adminPassword: PASSWORD });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), `/categories/${categoryId}`);
  assert.equal(await db.getItem(id), undefined);
});

test("a category with items in it cannot be deleted, even with the password", async () => {
  const id = await idOf("categories", "Tools");
  const ask = await page(`/categories/${id}/delete`);
  assert.ok(ask.includes("This category cannot be deleted yet."));
  assert.ok(!ask.includes('name="adminPassword"'));

  const response = await post(`/categories/${id}/delete`, { adminPassword: PASSWORD });
  assert.equal(response.status, 409);
  assert.ok((await response.text()).includes("This category still has items in it."));
  assert.ok(await db.getCategory(id));
  assert.equal((await db.getItems({ categoryId: id })).length, 2);
});

test("once its items are moved or deleted, the category can be deleted", async () => {
  const tools = await idOf("categories", "Tools");
  const meat = await idOf("categories", "Meat");
  await post(`/items/${await idOf("items", "Braai tongs")}/edit`, { ...tongs, categoryId: meat, adminPassword: PASSWORD });
  await post(`/items/${await idOf("items", "Folding grid")}/delete`, { adminPassword: PASSWORD });

  assert.equal((await post(`/categories/${tools}/delete`, { adminPassword: "guess" })).status, 403);
  const response = await post(`/categories/${tools}/delete`, { adminPassword: PASSWORD });
  assert.equal(response.status, 302);
  assert.equal(await db.getCategory(tools), undefined);
  assert.equal((await db.getItems()).length, 9);
});

test("a GET never changes anything", async () => {
  const id = await idOf("items", "Braai tongs");
  await get(`/items/${id}/delete`);
  await get(`/items/${id}/edit`);
  await get(`/categories/${await idOf("categories", "Tools")}/delete`);
  assert.equal((await db.getItems()).length, 10);
  assert.equal((await db.getCategories()).length, 4);
});

// ---------- safety ----------

test("with no admin password set on the server, changes are refused for everyone", async () => {
  const closed = createApp({ pool, adminPassword: "", log: () => {} }).listen(0, "127.0.0.1");
  await new Promise((resolve) => closed.once("listening", resolve));
  try {
    const id = await idOf("items", "Braai tongs");
    const response = await fetch(`http://127.0.0.1:${closed.address().port}/items/${id}/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ adminPassword: "" }),
    });
    assert.equal(response.status, 403);
    assert.ok((await response.text()).includes("no admin password has been set"));
    assert.ok(await db.getItem(id));
  } finally {
    closed.close();
  }
});

test("HTML and SQL typed into a form are stored and shown as plain text", async () => {
  const categoryId = await idOf("categories", "Tools");
  const name = "<script>alert(1)</script>'); DROP TABLE items; --";
  const response = await post("/items/new", { ...tongs, name, categoryId });
  assert.equal(response.status, 302);
  const html = await page(response.headers.get("location"));
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.equal((await db.getItems()).length, 11);
});

test("the database itself refuses bad stock, whatever the app does", async () => {
  const categoryId = await idOf("categories", "Tools");
  await assert.rejects(pool.query("INSERT INTO items (name, price_cents, quantity, category_id) VALUES ('x', -1, 1, $1)", [categoryId]), /items_price_cents_check/);
  await assert.rejects(pool.query("INSERT INTO items (name, price_cents, quantity, category_id) VALUES ('x', 1, -1, $1)", [categoryId]), /items_quantity_check/);
  await assert.rejects(pool.query("INSERT INTO items (name, price_cents, quantity) VALUES ('x', 1, 1)"), /null value in column "category_id"/);
  await assert.rejects(pool.query("DELETE FROM categories WHERE id = $1", [categoryId]), /violates foreign key constraint|violates RESTRICT/);
});
