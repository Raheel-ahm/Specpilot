// 7.3 Requirement Acquisition — Python Extraction & OCR Service Health
const { checkAiServiceHealth } = require('../../services/documentProcessingService');

exports.index = async (_req, res) => {
  res.status(200).json({
    success: true,
    module: 'acquisition',
    message: 'Document acquisition, text extraction, and OCR coordination is active.',
  });
};

exports.health = async (_req, res, next) => {
  try {
    const aiHealth = await checkAiServiceHealth();
    return res.status(aiHealth.reachable ? 200 : 503).json({
      success: aiHealth.reachable,
      aiService: {
        reachable: aiHealth.reachable,
        status: aiHealth.status || (aiHealth.reachable ? 'ok' : 'unavailable'),
        tesseractAvailable: Boolean(aiHealth.tesseract?.available),
        tesseractVersion: aiHealth.tesseract?.version || null,
        englishReady: Boolean(aiHealth.tesseract?.englishReady),
        limits: aiHealth.limits || null,
      },
    });
  } catch (err) {
    return next(err);
  }
};
