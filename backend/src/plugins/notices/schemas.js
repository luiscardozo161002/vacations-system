'use strict';

const Joi = require('joi');
const { listOf, isoDate, pageSize } = require('../../lib/list-query');
const employeeFilter = require('../../lib/employee-filter');

const id = Joi.number().integer().positive();
const timeString = Joi.string().pattern(/^\d{2}:\d{2}(:\d{2})?$/).message('El formato es HH:MM').allow(null);

const fields = {
  reason_id: id,
  absence_start_date: isoDate,
  absence_end_date: isoDate,
  absence_start_time: timeString,
  absence_end_time: timeString,
  include_saturday: Joi.boolean(),
  include_sunday: Joi.boolean(),
  remarks: Joi.string().max(255).allow(null),
};

const create = Joi.object({
  ...fields,
  employee_id: id.required(),
  reason_id: fields.reason_id.required(),
  absence_start_date: fields.absence_start_date.required(),
  absence_end_date: fields.absence_end_date.required(),
}).unknown(false);

const preview = Joi.object({
  employee_id: id.required(),
  reason_id: fields.reason_id.required(),
  absence_start_date: fields.absence_start_date.required(),
  absence_end_date: fields.absence_end_date.required(),
  absence_start_time: fields.absence_start_time,
  absence_end_time: fields.absence_end_time,
  include_saturday: fields.include_saturday,
  include_sunday: fields.include_sunday,
  ignore_notice_id: id,
}).unknown(false);

const update = Joi.object({ ...fields, employee_id: id }).min(1).unknown(false);

const params = Joi.object({
  noticeId: id.required(),
});

const filters = {
  employee_id: listOf(id),
  ...employeeFilter.schema,
  reason_id: listOf(id),
  kind: listOf(Joi.string().valid('request', 'notice')),
  status: listOf(Joi.string().valid('pending', 'approved', 'rejected', 'cancelled')),
  from: isoDate,
  to: isoDate,
};

const list = Joi.object({
  ...filters,
  sort: Joi.string(),
  page: Joi.number().integer().min(1).default(1),
  pageSize,
}).unknown(false);

const exportQuery = Joi.object(filters).unknown(false);

module.exports = { create, preview, update, params, list, exportQuery };
