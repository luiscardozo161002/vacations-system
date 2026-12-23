const db = require('../src/db');

const parseArguments = (argv) => {
  const values = {};

  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    if (!flag.startsWith('--') || argv[index + 1] === undefined) throw new Error(`Argumento no válido: ${flag}`);
    values[flag.slice(2)] = argv[index + 1];
  }

  return values;
};

const runCommand = async (command) => {

  try {
    await command(db);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }

};

module.exports = { parseArguments, runCommand };
