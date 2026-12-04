// The extra credit: changing or deleting stock needs a secret admin password.
// There are no user accounts yet, so one shared password stands guard. It
// comes from the ADMIN_PASSWORD environment variable and is never in the code.
const crypto = require("node:crypto");

// Comparing with === stops at the first wrong character, and how long that
// takes leaks how much of a guess was right. Hashing both sides to the same
// length and using timingSafeEqual takes the same time whatever was typed.
function samePassword(given, expected) {
  const hash = (text) => crypto.createHash("sha256").update(String(text)).digest();
  return crypto.timingSafeEqual(hash(given), hash(expected));
}

// Returns a message when the password is wrong, or null when it is right.
function makeAdminCheck(adminPassword) {
  return function checkAdmin(req) {
    // With no password configured, nothing destructive is allowed at all.
    // Failing closed is safer than letting everybody in.
    if (!adminPassword) return "Changes are switched off: no admin password has been set on the server.";
    if (!samePassword(req.body?.adminPassword ?? "", adminPassword)) return "That admin password is not right.";
    return null;
  };
}

module.exports = { makeAdminCheck };
