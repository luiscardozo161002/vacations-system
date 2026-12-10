const toMexicanDate = (iso) => iso.split('-').reverse().join('/');

module.exports = { toMexicanDate };
