// Every SQL statement in the app. All values go in as $1, $2 placeholders.
const LOW_STOCK = 5;

// PostgreSQL's error codes for the two constraint failures the app expects.
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
// Deleting a row that others point at through ON DELETE RESTRICT has a code
// of its own. PostgreSQL 18 reports it. Older versions report 23503.
const RESTRICT_VIOLATION = "23001";

// Ids come from the address bar. Anything that is not a plausible id can
// not match a row, and would make PostgreSQL raise an error if sent.
const isId = (id) => Number.isSafeInteger(id) && id >= 1 && id <= 2147483647;

const ITEM_COLUMNS = `
  items.id, items.name, items.description, items.price_cents AS "priceCents",
  items.quantity, items.category_id AS "categoryId", categories.name AS "categoryName"`;

function makeQueries(pool) {
  return {
    // ----- categories -----

    // LEFT JOIN so a category with no items still appears, with a count of 0.
    async getCategories() {
      const { rows } = await pool.query(`
        SELECT categories.id, categories.name, categories.description,
               COUNT(items.id)::int AS "itemCount",
               COALESCE(SUM(items.quantity), 0)::int AS "unitCount"
          FROM categories
          LEFT JOIN items ON items.category_id = categories.id
         GROUP BY categories.id
         ORDER BY lower(categories.name)`);
      return rows;
    },

    async getCategory(id) {
      if (!isId(id)) return undefined;
      const { rows } = await pool.query("SELECT id, name, description FROM categories WHERE id = $1", [id]);
      return rows[0];
    },

    // Returns the new id, or null when the name is already taken.
    async createCategory({ name, description }) {
      try {
        const { rows } = await pool.query(
          "INSERT INTO categories (name, description) VALUES ($1, $2) RETURNING id",
          [name, description],
        );
        return rows[0].id;
      } catch (error) {
        if (error.code === UNIQUE_VIOLATION) return null;
        throw error;
      }
    },

    // Returns "updated", "taken" (name in use) or "missing".
    async updateCategory(id, { name, description }) {
      if (!isId(id)) return "missing";
      try {
        const { rowCount } = await pool.query(
          "UPDATE categories SET name = $1, description = $2 WHERE id = $3",
          [name, description, id],
        );
        return rowCount === 1 ? "updated" : "missing";
      } catch (error) {
        if (error.code === UNIQUE_VIOLATION) return "taken";
        throw error;
      }
    },

    // Returns "deleted", "has-items" (the foreign key refused) or "missing".
    async deleteCategory(id) {
      if (!isId(id)) return "missing";
      try {
        const { rowCount } = await pool.query("DELETE FROM categories WHERE id = $1", [id]);
        return rowCount === 1 ? "deleted" : "missing";
      } catch (error) {
        if (error.code === RESTRICT_VIOLATION || error.code === FOREIGN_KEY_VIOLATION) return "has-items";
        throw error;
      }
    },

    // ----- items -----

    async getItems({ categoryId } = {}) {
      if (categoryId !== undefined && !isId(categoryId)) return [];
      const where = categoryId === undefined ? "" : "WHERE items.category_id = $1";
      const { rows } = await pool.query(
        `SELECT ${ITEM_COLUMNS} FROM items JOIN categories ON categories.id = items.category_id
         ${where} ORDER BY lower(items.name)`,
        categoryId === undefined ? [] : [categoryId],
      );
      return rows;
    },

    async getItem(id) {
      if (!isId(id)) return undefined;
      const { rows } = await pool.query(
        `SELECT ${ITEM_COLUMNS} FROM items JOIN categories ON categories.id = items.category_id WHERE items.id = $1`,
        [id],
      );
      return rows[0];
    },

    // Returns the new id, or null when the category does not exist.
    async createItem({ name, description, priceCents, quantity, categoryId }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO items (name, description, price_cents, quantity, category_id)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [name, description, priceCents, quantity, categoryId],
        );
        return rows[0].id;
      } catch (error) {
        if (error.code === FOREIGN_KEY_VIOLATION) return null;
        throw error;
      }
    },

    // Returns "updated", "no-category" or "missing".
    async updateItem(id, { name, description, priceCents, quantity, categoryId }) {
      if (!isId(id)) return "missing";
      try {
        const { rowCount } = await pool.query(
          `UPDATE items SET name = $1, description = $2, price_cents = $3, quantity = $4, category_id = $5
            WHERE id = $6`,
          [name, description, priceCents, quantity, categoryId, id],
        );
        return rowCount === 1 ? "updated" : "missing";
      } catch (error) {
        if (error.code === FOREIGN_KEY_VIOLATION) return "no-category";
        throw error;
      }
    },

    async deleteItem(id) {
      if (!isId(id)) return false;
      const { rowCount } = await pool.query("DELETE FROM items WHERE id = $1", [id]);
      return rowCount === 1;
    },

    // ----- the whole stockroom, for the home page -----

    async getSummary() {
      const { rows } = await pool.query(
        `SELECT COUNT(*)::int AS "itemCount",
                COALESCE(SUM(quantity), 0)::int AS "unitCount",
                COALESCE(SUM(quantity::bigint * price_cents), 0)::bigint AS "valueCents",
                COUNT(*) FILTER (WHERE quantity <= $1)::int AS "lowCount"
           FROM items`,
        [LOW_STOCK],
      );
      // bigint arrives from pg as a string, so it cannot lose precision.
      return { ...rows[0], valueCents: Number(rows[0].valueCents) };
    },
  };
}

module.exports = { makeQueries, LOW_STOCK };
