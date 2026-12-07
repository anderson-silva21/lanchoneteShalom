const { hasBrotherPermission } = require('../services/brotherPermissionsService');

function requireBrotherPermission(permission) {
  return (req, res, next) => {
    if (!hasBrotherPermission(req.user, permission)) return res.status(403).json({ message: 'Acesso restrito para está permissão da Gestão de Irmãos.' });
    return next();
  };
}

function requireAnyBrotherPermission(...permissions) {
  return (req, res, next) => {
    if (!permissions.some((permission) => hasBrotherPermission(req.user, permission))) return res.status(403).json({ message: 'Acesso restrito para está area da Gestão de Irmãos.' });
    return next();
  };
}

module.exports = { requireAnyBrotherPermission, requireBrotherPermission };
