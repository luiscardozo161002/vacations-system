const { createAdminAccount } = require('../src/db/accounts');
const { parseArguments, runCommand } = require('./cli');

runCommand(async (db) => {
  const { email, username, role, branches } = parseArguments(process.argv.slice(2));
  
  const { user, temporaryPassword } = await db.transaction((trx) =>
    createAdminAccount(trx, { email, username, role, branches: branches ? branches.split(',') : [] })
  );

  console.log(`Usuario creado: ${user.username} <${user.email}> con rol ${user.role}`);
  if (user.branches.length > 0) console.log(`Sedes: ${user.branches.join(', ')}`);
  console.log(`Contraseña temporal (se muestra una sola vez): ${temporaryPassword}`);
  console.log(`Debe cambiarla al iniciar sesión; vence el ${new Date(user.temporary_password_expires_at).toISOString().slice(0, 10)}.`);
});
