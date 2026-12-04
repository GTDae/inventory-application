const { body, validationResult, matchedData } = require("express-validator");
const { NotFoundError } = require("./errors");

// "149.99" or "149,99" or "150" becomes 14999 or 15000 cents.
const PRICE = /^\d{1,7}([.,]\d{1,2})?$/;
function toCents(price) {
  const [rands, cents = ""] = price.replace(",", ".").split(".");
  return Number(rands) * 100 + Number(cents.padEnd(2, "0"));
}

const validateItem = [
  body("name").trim()
    .notEmpty().withMessage("Give the item a name.")
    .isLength({ max: 80 }).withMessage("An item name can be up to 80 characters."),
  body("description").trim()
    .isLength({ max: 500 }).withMessage("A description can be up to 500 characters."),
  body("price").trim()
    .matches(PRICE).withMessage("Give the price in rand, like 149.99.")
    .bail()
    // A custom sanitiser: the form speaks rand, the database stores cents.
    .customSanitizer(toCents),
  body("quantity").trim()
    .isInt({ min: 0, max: 1000000 }).withMessage("Quantity must be a whole number, 0 or more.")
    .toInt(),
  body("categoryId")
    .isInt({ min: 1 }).withMessage("Choose a category.")
    .toInt(),
];

// What the form needs in order to show an item: the price back in rand.
const forForm = (item) => ({ ...item, price: item.priceCents === undefined ? "" : (item.priceCents / 100).toFixed(2) });
const fromValid = ({ name, description, price, quantity, categoryId }) => ({ name, description, priceCents: price, quantity, categoryId });

function makeItemController(db, checkAdmin) {
  async function findItem(req) {
    const item = await db.getItem(Number(req.params.id));
    if (!item) throw new NotFoundError("That item does not exist.");
    return item;
  }

  async function listItems(req, res) {
    res.render("items/index", { title: "All items", items: await db.getItems() });
  }

  async function showItem(req, res) {
    const item = await findItem(req);
    res.render("items/show", { title: item.name, item });
  }

  async function renderForm(res, status, locals) {
    res.status(status).render("items/form", { errors: [], needsPassword: false, categories: await db.getCategories(), ...locals });
  }

  async function newItemForm(req, res) {
    // /items/new?category=3 arrives from a category page with it preselected.
    await renderForm(res, 200, { title: "New item", item: { categoryId: Number(req.query.category) }, action: "/items/new" });
  }

  const createItem = [
    validateItem,
    async (req, res) => {
      const refuse = (errors) => renderForm(res, 400, { title: "New item", item: req.body, action: "/items/new", errors });
      const errors = validationResult(req).array();
      if (errors.length > 0) return refuse(errors);

      const id = await db.createItem(fromValid(matchedData(req)));
      if (id === null) return refuse([{ msg: "That category does not exist any more. Choose another." }]);
      res.redirect(`/items/${id}`);
    },
  ];

  async function editItemForm(req, res) {
    const item = await findItem(req);
    await renderForm(res, 200, { title: `Edit ${item.name}`, item: forForm(item), action: `/items/${item.id}/edit`, needsPassword: true });
  }

  const updateItem = [
    validateItem,
    async (req, res) => {
      const item = await findItem(req);
      const refuse = (status, errors) =>
        renderForm(res, status, { title: `Edit ${item.name}`, item: { ...req.body, id: item.id }, action: `/items/${item.id}/edit`, needsPassword: true, errors });

      const errors = validationResult(req).array();
      if (errors.length > 0) return refuse(400, errors);
      const denied = checkAdmin(req);
      if (denied) return refuse(403, [{ msg: denied }]);

      const result = await db.updateItem(item.id, fromValid(matchedData(req)));
      if (result === "no-category") return refuse(400, [{ msg: "That category does not exist any more. Choose another." }]);
      res.redirect(`/items/${item.id}`);
    },
  ];

  async function deleteItemForm(req, res) {
    const item = await findItem(req);
    res.render("items/delete", { title: `Delete ${item.name}`, item, errors: [] });
  }

  async function deleteItem(req, res) {
    const item = await findItem(req);
    const denied = checkAdmin(req);
    if (denied) {
      return res.status(403).render("items/delete", { title: `Delete ${item.name}`, item, errors: [{ msg: denied }] });
    }
    await db.deleteItem(item.id);
    res.redirect(`/categories/${item.categoryId}`);
  }

  return { listItems, showItem, newItemForm, createItem, editItemForm, updateItem, deleteItemForm, deleteItem };
}

module.exports = { makeItemController, toCents };
