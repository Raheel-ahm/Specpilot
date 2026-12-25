// 7.2 AI Consultation
const axios = require('axios');
const Project = require('../../models/Project');
const Consultation = require('./consultation.model');

const validId = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);

function accessibleProject(projectId, clientId) {
  return Project.findOne({ _id: projectId, $or: [{ clientId }, { clients: clientId }] }, 'name description');
}

function serialize(session) {
  return {
    id: session.id,
    title: session.messages[0]?.text.slice(0, 70) || 'Consultation',
    status: session.status,
    updatedAt: session.updatedAt,
    messages: session.messages,
  };
}

exports.history = async (req, res, next) => {
  try {
    const { projectId } = req.query;
    const clientId = req.user._id;
    const project = validId(projectId) && await accessibleProject(projectId, clientId);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found.' });
    }
    const sessions = await Consultation.find({ projectId, clientId, mode: 'chat' }).sort({ updatedAt: -1 });
    res.set('Cache-Control', 'no-store').json({ sessions: sessions.map(serialize) });
  } catch (error) {
    next(error);
  }
};

exports.message = async (req, res, next) => {
  const { projectId, consultationId, message } = req.body || {};
  const text = typeof message === 'string' ? message.trim() : '';
  if (!validId(projectId) || (consultationId !== undefined && !validId(consultationId))
      || !text || text.length > 2000 || text.includes('<|')) {
    return res.status(400).json({ success: false, message: 'Invalid project, consultation or message.' });
  }

  try {
    const clientId = req.user._id;
    const project = await accessibleProject(projectId, clientId);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found.' });
    }
    const scope = { projectId, clientId, mode: 'chat', status: 'in_progress' };
    const session = consultationId
      ? await Consultation.findOne({ ...scope, _id: consultationId })
      : new Consultation(scope);
    if (!session) {
      return res.status(404).json({ success: false, message: 'Active consultation not found.' });
    }

    // Keep the opening project description available in longer chats.
    const turns = session.messages;
    const start = /^(hi|hello|hey)[.! ]*$/i.test(turns[0]?.text) ? 2 : 0;
    const context = turns.length > 12
      ? [...turns.slice(start, start + 2), ...turns.slice(-10)]
      : turns;
    const history = context.map(turn => ({
      role: turn.role, content: turn.text,
    }));
    const timestamp = new Date();
    const { data } = await axios.post('/ai/consultation/question', {
      message: text, history,
      project: [project.name, project.description].filter(Boolean).join(' - ').replaceAll('<|', '< |'),
    }, {
      baseURL: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
      headers: { 'X-Internal-Service-Token': (process.env.AI_SERVICE_SECRET || '').trim() },
      timeout: 120000,
      maxRedirects: 0,
    });
    const reply = typeof data?.reply === 'string' ? data.reply.trim() : '';
    if (!reply || reply.length > 2000 || reply.includes('<|')) {
      return res.status(502).json({ success: false, message: 'Invalid consultation response.' });
    }
    session.messages.push({ role: 'user', text, timestamp }, { role: 'assistant', text: reply });
    await session.save();
    return res.json({ success: true, consultationId: session.id, reply, session: serialize(session) });
  } catch (error) {
    if (error.name === 'VersionError') {
      return res.status(409).json({ success: false, message: 'Conversation changed. Retry your message.' });
    }
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 422) {
        return res.status(422).json({ success: false, message: 'Please shorten your message.' });
      }
      const status = error.code === 'ECONNABORTED' ? 504 : 503;
      return res.status(status).json({ success: false, message: 'Consultation unavailable. Retry shortly.' });
    }
    return next(error);
  }
};
