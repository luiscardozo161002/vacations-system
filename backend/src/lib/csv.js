const config = require('../config');

const FORMULA_START = /^[=+\-@\t\r]/;

class CsvWriter {
  cell(value) {
    const text = String(value ?? '');
    return typeof value === 'string' && FORMULA_START.test(text) ? `'${text}` : text;
  }

  quote(value) {
    return `"${this.cell(value).replace(/"/g, '""')}"`;
  }

  write(rows) {
    return config.csv.bom + rows.map((row) => row.map((value) => this.quote(value)).join(',')).join('\r\n');
  }
}

module.exports = new CsvWriter();
