# Braai Stock

An inventory app for an imaginary braai shop, built with Express, EJS and
PostgreSQL for
[The Odin Project](https://www.theodinproject.com/lessons/node-path-nodejs-inventory-application).

![The stockroom page with totals and four categories](docs/screenshot.jpg)

The home page lists the categories. Choose one to see its items. Categories
and items can each be created, read, updated and deleted.

## The data

Two tables, written down in `db/schema.sql` before any code.

| Table | Columns |
| --- | --- |
| `categories` | `id`, `name` (unique, ignoring capitals), `description` |
| `items` | `id`, `name`, `description`, `price_cents`, `quantity`, `category_id` |

One category has many items. Every item belongs to exactly one category,
through the foreign key `items.category_id`.

The database enforces the rules itself: no nameless item, no negative price
or quantity, no item without a category.

### Deleting a category that has items

It is refused. The foreign key is `ON DELETE RESTRICT`, so the database will
not delete a category while items point at it. The delete page lists those
items with a link to move each one. Stock should not vanish because somebody
tidied up a category.

## The admin password

Editing or deleting anything asks for an admin password, which is the
project's extra credit. Creating does not. The password is the
`ADMIN_PASSWORD` environment variable. If it is not set, every change is
refused.

## Running it

It needs a PostgreSQL server.

```sh
npm install
createdb inventory_application
cp .env.sample .env    # then fill in DATABASE_URL and ADMIN_PASSWORD
npm run seed           # makes the tables and some made up stock, run it once
npm run dev            # http://localhost:3000
npm test               # 24 tests, in a database of their own that is dropped after
```

## Environment variables

| Name | Needed | What it is |
| --- | --- | --- |
| `DATABASE_URL` | Yes | `postgresql://role:password@host:5432/database` |
| `ADMIN_PASSWORD` | Yes, to change anything | The password the edit and delete forms ask for |
| `PORT` | No | Port to listen on. 3000 by default. Hosts set it themselves. |

## How it is laid out

| Path | Job |
| --- | --- |
| `app.js` | Builds the Express app |
| `routes/` | One router for categories, one for items |
| `controllers/` | What each route does, the validation rules, and the admin check |
| `db/schema.sql` | The tables |
| `db/queries.js` | Every SQL statement, all with placeholders |
| `db/populatedb.js` | Creates the tables and seeds them. Takes a database address |
| `views/` | EJS templates |
| `public/styles.css` | Styles |

## Deploying

Set `DATABASE_URL` and `ADMIN_PASSWORD` in the host's settings. The start
command is `npm start`. Seed the hosted database once, from your own machine:

```sh
node db/populatedb.js <the hosted database's address>
```
