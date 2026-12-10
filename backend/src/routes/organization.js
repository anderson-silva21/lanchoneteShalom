const express = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { authenticate } = require('../middleware/auth');
const { requireAnyBrotherPermission, requireBrotherPermission } = require('../middleware/brotherAccess');
const {
  assignResponsible, buildTree, createBrotherAndAddMinistryMember, createBrotherAndAssignResponsible,
  endResponsible, getBoardSettings, saveBoardService, saveBoardSettings, saveUnit
} = require('../services/organizationService');
const {
  createEdge, createNode, deleteEdge, deleteNode, getChart, rebuildChartLayout, savePositions, updateNode
} = require('../services/organizationChartService');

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
const optionalPositive = z.coerce.number().int().positive().nullable().optional();
const boardColor = z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional();
const boardIcon = z.enum(['music', 'users', 'church', 'heart', 'book', 'cross', 'star', 'flame', 'handshake', 'landmark']).nullable().optional();
const unitSchema = z.object({
  parent_unit_id: z.coerce.number().int().positive().nullable().optional(),
  unit_type: z.string().trim().min(2).max(80),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  started_on: isoDate,
  active: z.boolean().default(true),
  board_accent: boardColor,
  board_soft: boardColor,
  board_icon: boardIcon,
  board_order: z.coerce.number().int().min(0).max(9999).nullable().optional()
}).strict();
const unitPatchSchema = z.object({
  parent_unit_id: z.coerce.number().int().positive().nullable().optional(),
  unit_type: z.string().trim().min(2).max(80).optional(),
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  started_on: isoDate.optional(),
  active: z.boolean().optional(),
  board_accent: boardColor,
  board_soft: boardColor,
  board_icon: boardIcon,
  board_order: z.coerce.number().int().min(0).max(9999).nullable().optional()
}).strict();
const boardSettingsSchema = z.object({
  title_eyebrow: z.string().trim().max(120).nullable().optional(),
  title_override: z.string().trim().max(200).nullable().optional(),
  footer_text: z.string().trim().max(240).nullable().optional()
}).strict();
const boardServiceSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  responsible_brother_id: optionalPositive,
  organizational_unit_id: optionalPositive,
  responsibility_started_on: isoDate.optional(),
  active: z.boolean().optional()
}).strict();
const chartNodeSchema = z.object({
  kind: z.enum(['unit', 'service', 'person', 'label']).default('unit'),
  unit_id: optionalPositive,
  ministry_id: optionalPositive,
  brother_id: optionalPositive,
  assignment_id: optionalPositive,
  parent_unit_id: optionalPositive,
  title: z.string().trim().min(1).max(160).optional(),
  subtitle: z.string().trim().max(160).nullable().optional(),
  unit_type: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  started_on: isoDate.optional(),
  is_primary: z.boolean().optional(),
  pos_x: z.coerce.number().optional(),
  pos_y: z.coerce.number().optional(),
  width: z.coerce.number().positive().optional(),
  height: z.coerce.number().positive().optional()
}).strict();
const chartEdgeSchema = z.object({
  kind: z.enum(['hierarchy', 'functional']).default('hierarchy'),
  source_node_id: z.coerce.number().int().positive(),
  target_node_id: z.coerce.number().int().positive(),
  label: z.string().trim().max(120).nullable().optional()
}).strict();
const chartPositionsSchema = z.object({
  nodes: z.array(z.object({
    id: z.coerce.number().int().positive(),
    pos_x: z.coerce.number(),
    pos_y: z.coerce.number(),
    width: z.coerce.number().positive().optional(),
    height: z.coerce.number().positive().optional()
  }).strict())
}).strict();

router.use(accessLimit, authenticate);
router.get('/tree', requireAnyBrotherPermission('brothers:read','brothers:ministries:manage','brothers:groups:manage',
  'brothers:pastoral:manage','brothers:pastoral:coordinate','brothers:followups:read','brothers:followups:create','brothers:self:access'),
(req, res) => res.json(buildTree(req.user)));

router.get('/chart', requireAnyBrotherPermission('brothers:read','brothers:ministries:manage','brothers:groups:manage',
  'brothers:pastoral:manage','brothers:pastoral:coordinate','brothers:followups:read','brothers:followups:create','brothers:self:access'),
(req, res) => res.json(getChart(req.user)));

router.put('/chart/positions', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  return res.json(savePositions(chartPositionsSchema.parse(req.body), req.user));
});

router.post('/chart/rebuild', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  return res.json(rebuildChartLayout(req.user));
});

router.post('/chart/nodes', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  return res.status(201).json(createNode(chartNodeSchema.parse(req.body), req.user, req));
});

router.patch('/chart/nodes/:id', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  return res.json(updateNode(Number(req.params.id), chartNodeSchema.partial().parse(req.body), req.user, req));
});

router.delete('/chart/nodes/:id', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  return res.json(deleteNode(Number(req.params.id), req.user));
});

router.post('/chart/edges', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  return res.status(201).json(createEdge(chartEdgeSchema.parse(req.body), req.user, req));
});

router.delete('/chart/edges/:id', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  return res.json(deleteEdge(Number(req.params.id), req.user, req));
});

router.get('/board-settings', requireAnyBrotherPermission('brothers:read','brothers:ministries:manage','brothers:groups:manage',
  'brothers:pastoral:manage','brothers:pastoral:coordinate','brothers:followups:read','brothers:followups:create','brothers:self:access'),
(req, res) => res.json(getBoardSettings()));

router.put('/board-settings', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  return res.json(saveBoardSettings(boardSettingsSchema.parse(req.body), req.user, req));
});

router.post('/units', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  const payload = unitSchema.parse(req.body);
  return res.status(201).json({ id: saveUnit(null, payload, req.user, req) });
});

router.patch('/units/:id', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  const payload = unitPatchSchema.parse(req.body);
  return res.json({ id: saveUnit(Number(req.params.id), payload, req.user, req) });
});

router.post('/services', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  return res.status(201).json(saveBoardService(null, boardServiceSchema.parse(req.body), req.user, req));
});

router.patch('/services/:id', requireBrotherPermission('brothers:pastoral:manage'), (req, res) => {
  return res.json(saveBoardService(Number(req.params.id), boardServiceSchema.partial().extend({
    name: z.string().trim().min(2).max(160).optional()
  }).strict().parse(req.body), req.user, req));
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
