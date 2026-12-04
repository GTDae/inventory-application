const { Router } = require("express");

function makeItemRouter(controller) {
  const router = Router();

  router.get("/", controller.listItems);
  router.get("/new", controller.newItemForm);
  router.post("/new", controller.createItem);
  router.get("/:id", controller.showItem);
  router.get("/:id/edit", controller.editItemForm);
  router.post("/:id/edit", controller.updateItem);
  router.get("/:id/delete", controller.deleteItemForm);
  router.post("/:id/delete", controller.deleteItem);

  return router;
}

module.exports = { makeItemRouter };
