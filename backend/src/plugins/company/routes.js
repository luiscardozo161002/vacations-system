const CrudRoutes = require('../../lib/crud/crud-routes');
const config = require('../../config');
const service = require('./service');
const schemas = require('./schemas');

class CompanyRoutes extends CrudRoutes {
  routes() {
    return [...super.routes(), this.logoRoute(), this.uploadLogoRoute()];
  }

  logoRoute() {
    return this.route({
      method: 'GET',
      path: `${this.itemPath()}/logo`,
      description: 'Company logo image, public so emails and screens can show it',
      permission: false,
      validate: { params: this.schemas.params },
      handler: async (request, h) => {
        const { logo_data: data, logo_type: type } = await this.service.findLogo(request.params.companyId);
        return h.response(data).type(type).header('cache-control', 'public, max-age=31536000, immutable');
      },
    });
  }

  uploadLogoRoute() {
    return this.route({
      action: 'logo',
      method: 'PUT',
      path: `${this.itemPath()}/logo`,
      description: 'Upload the company logo as a PNG or JPG image',
      permission: this.permissions.update,
      validate: { params: this.schemas.params },
      payload: {
        parse: false,
        output: 'data',
        maxBytes: config.company.logoMaxBytes,
        allow: ['image/png', 'image/jpeg'],
      },
      handler: (request) => this.service.saveLogo(request.params.companyId, request.payload, this.scope(request)),
    });
  }
}

module.exports = new CompanyRoutes({
  name: 'company',
  tag: 'companies',
  path: '/api/v1/companies',
  idParam: 'companyId',
  primaryKey: 'company_id',
  label: { singular: 'company', plural: 'companies' },
  permissions: { view: 'companies:view', create: 'companies:create', update: 'companies:update', delete: 'companies:delete' },
  schemas,
  service,
  audit: {
    entity: 'company',
    events: { create: 'COMPANY_CREATED', update: 'COMPANY_UPDATED', remove: 'COMPANY_DEACTIVATED', logo: 'COMPANY_LOGO_UPDATED' },
  },
}).plugin();