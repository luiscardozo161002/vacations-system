'use strict';

const { logoUrl } = require('../../lib/company-logo');

const ID_COLUMN = 'company_id';
const EDITABLE_FIELDS = ['folio', 'company_name', 'location', 'phone_number', 'rfc', 'color', 'status'];
const COLUMNS = [ID_COLUMN, ...EDITABLE_FIELDS, 'created_at', 'updated_at', logoUrl()];

module.exports = { ID_COLUMN, EDITABLE_FIELDS, COLUMNS };