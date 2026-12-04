const { body, validationResult, matchedData } = require("express-validator");
const { NotFoundError } = require("./errors");

const validateCategory = [
  body("name").trim()
    .notEmpty().withMessage("Give the category a name.")
    .isLength({ max: 60 }).withMessage("A category name can be up to 60 characters."),
  body("description").trim()
    .isLength({ max: 300 }).withMessage("A description can be up to 300 characters."),
];

function makeCategoryController(db, checkAdmin) {
  async function findCategory(req) {
    const category = await db.getCategory(Number(req.params.id));
    if (!category) throw new NotFoundError("That category does not exist.");
    return category;
  }

  async function showCategory(req, res) {
    const category = await findCategory(req);
    const items = await db.getItems({ categoryId: category.id });
    res.render("categories/show", { title: category.name, category, items });
  }

  function newCategoryForm(req, res) {
    res.render("categories/form", { title: "New category", category: {}, errors: [], action: "/categories/new", needsPassword: false });
  }

  const createCategory = [
    validateCategory,
    async (req, res) => {
      const errors = validationResult(req).array();
      const refuse = (list) =>
        res.status(400).render("categories/form", { title: "New category", category: req.body, errors: list, action: "/categories/new", needsPassword: false });

      if (errors.length > 0) return refuse(errors);

      const id = await db.createCategory(matchedData(req));
      if (id === null) return refuse([{ msg: "There is already a category with that name." }]);
      res.redirect(`/categories/${id}`);
    },
  ];

  async function editCategoryForm(req, res) {
    const category = await findCategory(req);
    res.render("categories/form", { title: `Edit ${category.name}`, category, errors: [], action: `/categories/${category.id}/edit`, needsPassword: true });
  }

  const updateCategory = [
    validateCategory,
    async (req, res) => {
      const category = await findCategory(req);
      const errors = validationResult(req).array();
      const refuse = (status, list) =>
        res.status(status).render("categories/form", {
          title: `Edit ${category.name}`,
          category: { ...req.body, id: category.id },
          errors: list,
          action: `/categories/${category.id}/edit`,
          needsPassword: true,
        });

      if (errors.length > 0) return refuse(400, errors);
      const denied = checkAdmin(req);
      if (denied) return refuse(403, [{ msg: denied }]);

      const result = await db.updateCategory(category.id, matchedData(req));
      if (result === "taken") return refuse(400, [{ msg: "There is already a category with that name." }]);
      res.redirect(`/categories/${category.id}`);
    },
  ];

  async function deleteCategoryForm(req, res) {
    const category = await findCategory(req);
    const items = await db.getItems({ categoryId: category.id });
    res.render("categories/delete", { title: `Delete ${category.name}`, category, items, errors: [] });
  }

  async function deleteCategory(req, res) {
    const category = await findCategory(req);
    const refuse = async (status, message) =>
      res.status(status).render("categories/delete", {
        title: `Delete ${category.name}`,
        category,
        items: await db.getItems({ categoryId: category.id }),
        errors: [{ msg: message }],
      });

    const denied = checkAdmin(req);
    if (denied) return refuse(403, denied);

    // The app does not check for items first and then delete. Between the
    // two steps someone could add an item. It asks the database to delete,
    // and the foreign key gives the answer in one step.
    const result = await db.deleteCategory(category.id);
    if (result === "has-items") return refuse(409, "This category still has items in it. Move or delete them first.");
    res.redirect("/");
  }

  return { showCategory, newCategoryForm, createCategory, editCategoryForm, updateCategory, deleteCategoryForm, deleteCategory };
}

module.exports = { makeCategoryController };
