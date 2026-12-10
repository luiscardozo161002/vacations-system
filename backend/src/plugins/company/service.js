const CrudService = require('../../lib/crud/crud-service');
const db = require('../../db');
const { AppError } = require('../../lib/app-error');
const { assertCanEdit } = require('../../lib/org-access');
const repository = require('./repository');
const { EDITABLE_FIELDS } = require('./fields');

const IMAGE_SIGNATURES = [
  { type: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
];

const imageTypeOf = (data) =>
  IMAGE_SIGNATURES.find(({ bytes }) => data.subarray(0, bytes.length).equals(Buffer.from(bytes)))?.type;

const OPTIONAL_TEXT = ['location', 'phone_number', 'rfc'];

const blankToNull = (data) =>
  Object.fromEntries(Object.entries(data).map(([field, value]) => [field, OPTIONAL_TEXT.includes(field) && value === '' ? null : value]));

class CompanyService extends CrudService {
  create(data) {
    return super.create(blankToNull(data));
  }

  async assertNoActiveBranches(companyId) {
    const row = await db('branches').where({ company_id: companyId, status: 'active' }).count('* as total').first();
    if (Number(row.total) > 0) {
      throw new AppError('COMPANY_HAS_BRANCHES', 'Primero da de baja las sedes activas de la empresa');
    }
  }

  async update(id, data, scope) {
    assertCanEdit(data, scope);
    if (data.status === 'inactive') await this.assertNoActiveBranches(id);
    return super.update(id, blankToNull(data), scope);
  }

  async saveLogo(id, data, scope) {
    assertCanEdit({ logo: true }, scope);
    const type = Buffer.isBuffer(data) ? imageTypeOf(data) : undefined;
    if (!type) throw new AppError('INVALID_LOGO', 'El logotipo debe ser una imagen PNG o JPG');
    await this.findById(id, scope);
    await db('company').where('company_id', id).update({ logo_data: data, logo_type: type, updated_at: db.fn.now() });
    return this.findById(id, scope);
  }

  async findLogo(id) {
    const logo = await db('company').where('company_id', id).first('logo_data', 'logo_type');
    if (!logo?.logo_data) throw new AppError('LOGO_NOT_FOUND', 'La empresa no tiene logotipo');
    return logo;
  }

  async remove(id, scope) {
    await this.assertNoActiveBranches(id);
    return super.remove(id, scope);
  }
}

module.exports = new CompanyService({
  repository,
  editableFields: EDITABLE_FIELDS,
  notFound: { code: 'COMPANY_NOT_FOUND', message: 'La empresa no existe' },
});
