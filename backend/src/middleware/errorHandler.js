const { logRequestError } = require('./requestLogger');

function getSqliteErrorResponse(error) {
  if (typeof error.code !== 'string' || !error.code.startsWith('SQLITE_CONSTRAINT')) return null;

  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' && /products\.internal_code/.test(error.message)) {
    return {
      status: 409,
      message: 'Codigo interno ja cadastrado.'
    };
  }

  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' && /ministries\.name/.test(error.message)) {
    return {
      status: 409,
      message: 'Já existe um serviço com este nome (mesmo inativo). Reative ou use outro nome.'
    };
  }

  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' && /prayer_groups\.name/.test(error.message)) {
    return {
      status: 409,
      message: 'Já existe um grupo com este nome (mesmo inativo). Reative ou use outro nome.'
    };
  }

  return {
    status: 400,
    message: 'Dados violam uma regra do banco de dados.'
  };
}

function getUploadErrorResponse(error) {
  if (error?.name === 'MulterError' && error.code === 'LIMIT_FILE_SIZE') {
    return {
      status: 413,
      message: 'Arquivo grande demais. O limite da importação do Quadrante é 64 MB.'
    };
  }
  if (error?.type === 'entity.too.large' || error?.status === 413 || error?.statusCode === 413) {
    return {
      status: 413,
      message: 'Arquivo grande demais para o servidor (HTTP 413). Se houver proxy/IIS/nginx na frente, aumente o limite de body.'
    };
  }
  return null;
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const isValidationError = error.name === 'ZodError';
  const sqliteResponse = getSqliteErrorResponse(error) || {};
  const uploadResponse = getUploadErrorResponse(error) || {};
  const isJsonSyntaxError = error.type === 'entity.parse.failed';
  const status = isValidationError
    ? 400
    : uploadResponse.status || sqliteResponse.status || error.status || error.statusCode || 500;
  const payload = {
    message: uploadResponse.message
      || sqliteResponse.message
      || (isValidationError ? 'Dados invalidos.' : isJsonSyntaxError ? 'JSON invalido.' : (status === 500 ? 'Erro interno no servidor.' : error.message)),
    requestId: req.id
  };

  if (isValidationError) payload.issues = error.issues;
  if (error.details && status < 500) payload.details = error.details;

  if (process.env.NODE_ENV !== 'production' && status === 500) {
    payload.detail = error.message;
  }

  logRequestError(error, req, status, {
    responseMessage: payload.message,
    issues: isValidationError && !req.originalUrl.startsWith('/api/brothers') && !req.originalUrl.startsWith('/api/pastoral') ? error.issues : undefined,
    details: error.details
  });

  return res.status(status).json(payload);
}

module.exports = errorHandler;
