// Braai Stock: an inventory app for an imaginary braai shop.
// Run with: npm run dev   (needs DATABASE_URL and ADMIN_PASSWORD, see the README)
const express = require("express");
const path = require("node:path");
const { makeQueries, LOW_STOCK } = require("./db/queries");
const { makeAdminCheck } = require("./controllers/admin");
const { makeCategoryController } = require("./controllers/categoryController");
const { makeItemController } = require("./controllers/itemController");
const { makeCategoryRouter } = require("./routes/categoryRouter");
const { makeItemRouter } = require("./routes/itemRouter");

const rand = new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" });

function createApp({ pool, adminPassword = process.env.ADMIN_PASSWORD, log = console.error }) {
  const app = express();
  const db = makeQueries(pool);
  const checkAdmin = makeAdminCheck(adminPassword);

  app.set("views", path.join(__dirname, "views"));
  app.set("view engine", "ejs");

  // Helpers every view can use.
  app.locals.formatCents = (cents) => rand.format(cents / 100);
  app.locals.lowStock = LOW_STOCK;
  app.locals.stockLabel = (quantity) => (quantity === 0 ? "Out of stock" : quantity <= LOW_STOCK ? "Low stock" : "In stock");

  app.use(express.static(path.join(__dirname, "public")));
  app.use(express.urlencoded({ extended: true }));

  app.get("/", async (req, res) => {
    const [categories, summary] = await Promise.all([db.getCategories(), db.getSummary()]);
    res.render("index", { title: "Stockroom", categories, summary });
  });
  app.use("/categories", makeCategoryRouter(makeCategoryController(db, checkAdmin)));
  app.use("/items", makeItemRouter(makeItemController(db, checkAdmin)));

  app.use((req, res) => {
    res.status(404).render("error", { title: "Page not found", message: "There is no page at that address." });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (!err.statusCode) log(err);
    const status = err.statusCode ?? 500;
    res.status(status).render("error", {
      title: status === 404 ? "Not found" : "Something went wrong",
      message: err.statusCode ? err.message : "The server hit a problem. Please try again.",
    });
  });

  return app;
}

if (require.main === module) {
  const { createPool } = require("./db/pool");
  const PORT = process.env.PORT || 3000;
  createApp({ pool: createPool() }).listen(PORT, (error) => {
    if (error) throw error;
    console.log(`Braai Stock listening on port ${PORT}`);
  });
}

module.exports = { createApp };
