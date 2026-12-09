const express = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { authenticate } = require('../middleware/auth');
const { requireAnyBrotherPermission, requireBrotherPermission } = require('../middleware/brotherAccess');
const { assignResponsible, buildTree, createBrotherAndAddMinistryMember, createBrotherAndAssignResponsible, endResponsible, saveUnit } = require('../services/organizationService');

const router = express.Router();
const accessLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 180,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Muitas requisicoes de estrutura. Tente novamente em instantes.' }
});
const isoDate = z.string().refine((value) => {
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}, 'Informe uma data válida no formato AAAA-MM-DD.');
const unitSchema = z.object({
  parent_unit_id: z.coerce.number().int().positive().nullable().optional(),
  unit_type: z.string().trim().min(2).max(80),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  started_on: isoDate,
  active: z.boolean().default(true)
}).strict();

router.use(accessLimit, authenticate);
router.get('/tree', requireAnyBrotherPermission('brothers:read','brothers:ministries:manage','brothers:groups:manage',
  'brothers:pastoral:manage','brothers:pastoral:coordinate','brothers:followups:read','brothers:followups:create','brothers:self:access'),
(req, res) => res.json(buildTree(req.user)));

router.post('/units', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  const payload = unitSchema.parse(req.body);
  return res.status(201).json({ id: saveUnit(null, payload, req.user, req) });
});

router.patch('/units/:id', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  const payload = unitSchema.parse(req.body);
  return res.json({ id: saveUnit(Number(req.params.id), payload, req.user, req) });
});

router.post('/units/:id/responsibles', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  const payload = z.object({
    brother_id: z.coerce.number().int().positive(),
    function_title: z.string().trim().min(2).max(120),
    is_primary: z.boolean().default(false),
    started_on: isoDate
  }).strict().parse(req.body);
  return res.status(201).json(assignResponsible(Number(req.params.id), payload, req.user, req));
});

router.post('/units/:id/responsibles/with-brother', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  const payload = z.object({
    brother: z.object({ full_name: z.string().trim().min(3).max(160), preferred_name: z.string().trim().max(100).nullable().optional() }).strict(),
    function_title: z.string().trim().min(2).max(120), is_primary: z.boolean().default(false), started_on: isoDate
  }).strict().parse(req.body);
  return res.status(201).json(createBrotherAndAssignResponsible(Number(req.params.id), payload.brother, payload, req.user, req));
});

router.post('/ministries/:id/members/with-brother', requireBrotherPermission('brothers:ministries:manage'), (req, res) => {
  const payload = z.object({
    brother: z.object({ full_name: z.string().trim().min(3).max(160), preferred_name: z.string().trim().max(100).nullable().optional() }).strict(),
    structure_node_id: z.coerce.number().int().positive().nullable().optional(),
    function_title: z.string().trim().max(120).nullable().optional(), started_on: isoDate
  }).strict().parse(req.body);
  return res.status(201).json(createBrotherAndAddMinistryMember(Number(req.params.id), payload.structure_node_id, payload.brother, payload, req.user, req));
});

router.patch('/responsibles/:id/end', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  const payload = z.object({ ended_on: isoDate }).strict().parse(req.body);
  return res.json(endResponsible(Number(req.params.id), payload.ended_on, req.user, req));
});

module.exports = router;
