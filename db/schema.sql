-- The tables, written down before any code, as the brief asks.
--
-- Two entities. A category has many items. An item belongs to exactly one
-- category.
--
--   categories 1 ───< items
--
-- Constraints do the policing: the database itself refuses a nameless item,
-- a negative price, a negative quantity, or an item in no category.

CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  name        VARCHAR ( 60 ) NOT NULL,
  description VARCHAR ( 300 ) NOT NULL DEFAULT ''
);

-- No two categories with the same name, whatever the capital letters.
CREATE UNIQUE INDEX IF NOT EXISTS categories_name_unique ON categories (lower(name));

CREATE TABLE IF NOT EXISTS items (
  id          INTEGER PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  name        VARCHAR ( 80 ) NOT NULL,
  description VARCHAR ( 500 ) NOT NULL DEFAULT '',
  -- Money as a whole number of cents. Decimals of a rand in floating point
  -- do not add up exactly.
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  quantity    INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  -- The foreign key. ON DELETE RESTRICT is the answer to "what happens if
  -- you delete a category with items in it?": the database refuses. The
  -- items must be moved or deleted first, so stock never vanishes by accident.
  category_id INTEGER NOT NULL REFERENCES categories (id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS items_category_id ON items (category_id);
