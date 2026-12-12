const isProd = process.env.NODE_ENV === 'production';

module.exports = (err, req, res, _next) => {
  if (!isProd) {
    console.error(`[Error] ${req.method} ${req.originalUrl}:`, err.message);
  } else {
    console.error(`[Error] ${req.method} ${req.originalUrl}: ${err.code || err.name || 'Error'}`);
  }

  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_JSON',
      message: 'Invalid JSON payload in request body.',
    });
  }

  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: errors[0]?.message || 'Validation failed.',
      errors,
    });
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || 'field';
    return res.status(409).json({
      success: false,
      code: 'DUPLICATE_KEY',
      message: field === 'email' ? 'An account with this email already exists.' : `Duplicate value for ${field}.`,
      field,
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      code: 'INVALID_ID',
      message: 'Invalid resource identifier.',
    });
  }

  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      code: err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
      message: 'Your session is invalid or has expired. Please sign in again.',
    });
  }

  if (
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoServerSelectionError' ||
    /topology was destroyed|buffering timed out/i.test(err.message || '')
  ) {
    return res.status(503).json({
      success: false,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database service is temporarily unavailable. Please try again shortly.',
    });
  }

  const status = err.status || err.statusCode || 500;
  const message =
    status >= 500 && isProd
      ? 'An unexpected server error occurred. Please try again later.'
      : err.message || 'An unexpected server error occurred.';

  return res.status(status).json({
    success: false,
    code: err.code || (status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR'),
    message,
    ...(err.errors ? { errors: err.errors } : {}),
  });
};
