const CrudRoutes = require('../../lib/crud/crud-routes');
const service = require('./service');
const schemas = require('./schemas');

class UserRoutes extends CrudRoutes {
  routes() {
    return [...super.routes(), this.listBranchesRoute(), this.replaceBranchesRoute()];
  }

  listBranchesRoute() {
    return this.route({
      method: 'GET',
      path: `${this.itemPath()}/branches`,
      description: 'List the branches assigned to a user',
      permission: this.permissions.view,
      validate: { params: this.schemas.params },
      handler: (request) => this.service.findBranches(request.params.userId, this.scope(request)),
    });
  }

  replaceBranchesRoute() {
    return this.route({
      action: 'branches',
      method: 'PUT',
      path: `${this.itemPath()}/branches`,
      description: 'Replace the branches assigned to a user',
      permission: this.permissions.update,
      validate: { params: this.schemas.params, payload: this.schemas.branches },
      handler: (request) =>
        this.service.replaceBranches(request.params.userId, request.payload.branch_ids, this.scope(request)),
    });
  }
}

module.exports = new UserRoutes({
  name: 'users',
  tag: 'users',
  path: '/api/v1/users',
  idParam: 'userId',
  primaryKey: 'user_id',
  label: { singular: 'user', plural: 'users' },
  descriptions: {
    list: 'List users (never returns password_hash)',
    get: 'Get a user by ID (never returns password_hash)',
    create: 'Create a user with a temporary password that is only sent to their email',
    update: 'Update a user (passwords are never set here: they are changed by the user or reset by email)',
  },
  permissions: { view: 'users:view', create: 'users:create', update: 'users:update', delete: 'users:delete' },
  schemas,
  service,
  audit: {
    entity: 'user',
    events: {
      create: 'USER_CREATED',
      update: 'USER_UPDATED',
      remove: 'USER_DEACTIVATED',
      branches: 'USER_BRANCHES_CHANGED',
    },
  },
}).plugin();
