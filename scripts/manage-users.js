const { createPasswordRecord, normalizeUsername, readUsers, writeUsers } = require("../server/auth");

function option(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function requireUsername() {
  const username = normalizeUsername(option("username"));
  if (!username) throw new Error("Pass --username <name>");
  return username;
}

function setUser() {
  const username = requireUsername();
  const role = option("role");
  const password = process.env.WOW_USER_PASSWORD;
  if (!["admin", "user"].includes(role)) throw new Error("Pass --role admin or --role user");
  if (role === "admin" && username !== "admin") {
    throw new Error('The administrator username must be "admin"');
  }
  if (!password || password.length < 12) {
    throw new Error("WOW_USER_PASSWORD must contain at least 12 characters");
  }

  const users = readUsers();
  const index = users.findIndex((user) => normalizeUsername(user.username) === username);
  // Пароль участнику из консоли — временный, как и из админки; --permanent отключает требование смены.
  const mustChangePassword = role === "user" && !process.argv.includes("--permanent");
  const nextUser = {
    // Сохраняем исходное написание логина существующего пользователя.
    username: index >= 0 ? users[index].username : username,
    role,
    rosterAccountId: role === "user" ? (option("roster-account-id") || users[index]?.rosterAccountId || null) : null,
    sessionVersion: Number(index >= 0 ? users[index].sessionVersion || 0 : 0) + (index >= 0 ? 1 : 0),
    ...(mustChangePassword ? { mustChangePassword: true } : {}),
    password: createPasswordRecord(password)
  };
  if (index >= 0) users[index] = nextUser;
  else users.push(nextUser);
  writeUsers(users);
  console.log(`${index >= 0 ? "Updated" : "Created"} ${role} user: ${username}`);
}

function listUsers() {
  const users = readUsers()
    .map(({ username, role, rosterAccountId, mustChangePassword }) => ({
      username,
      role,
      rosterAccountId: rosterAccountId || "—",
      password: mustChangePassword ? "временный" : "свой"
    }))
    .sort((left, right) => left.username.localeCompare(right.username));
  if (users.length === 0) {
    console.log("No users configured");
    return;
  }
  console.table(users);
}

function removeUser() {
  const username = requireUsername();
  const users = readUsers();
  const nextUsers = users.filter((user) => normalizeUsername(user.username) !== username);
  if (nextUsers.length === users.length) throw new Error(`User not found: ${username}`);
  writeUsers(nextUsers);
  console.log(`Removed user: ${username}`);
}

try {
  const command = process.argv[2];
  if (command === "set") setUser();
  else if (command === "list") listUsers();
  else if (command === "remove") removeUser();
  else throw new Error("Use set, list, or remove");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
