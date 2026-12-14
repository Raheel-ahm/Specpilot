// 7.3 Requirement Acquisition — Local Backend Extraction & OCR Health
const { getLocalExtractionHealth } = require('../../services/documentProcessingService');

exports.index = async (_req, res) => {
  res.status(200).json({
    success: true,
    module: 'acquisition',
    message: 'Document acquisition, text extraction, and OCR service is active in backend.',
  });
};

exports.health = async (_req, res, next) => {
  try {
    const health = await getLocalExtractionHealth();
    return res.status(health.reachable ? 200 : 503).json({
      success: health.reachable,
      aiService: {
        reachable: health.reachable,
        status: health.status || 'ok',
        tesseractAvailable: Boolean(health.tesseract?.available),
        tesseractVersion: health.tesseract?.version || null,
        englishReady: Boolean(health.tesseract?.englishReady),
        limits: health.limits || null,
      },
    });
  } catch (err) {
    return next(err);
  }
};
