const { Server } = require('socket.io');

let io;
module.exports = function initSocket(server) {
  io = new Server(server, { cors: { origin: process.env.CLIENT_URL || 'http://localhost:5173' } });
  io.on('connection', (socket) => {
    socket.on('join-project', (projectId) => socket.join(projectId));
  });
  return io;
};
module.exports.getIO = () => io;
