const { Router } = require("express");

function makeCategoryRouter(controller) {
  const router = Router();

  // "new" has to come before ":id", or Express would read it as an id.
  router.get("/new", controller.newCategoryForm);
  router.post("/new", controller.createCategory);
  router.get("/:id", controller.showCategory);
  router.get("/:id/edit", controller.editCategoryForm);
  router.post("/:id/edit", controller.updateCategory);
  router.get("/:id/delete", controller.deleteCategoryForm);
  router.post("/:id/delete", controller.deleteCategory);

  return router;
}

module.exports = { makeCategoryRouter };
