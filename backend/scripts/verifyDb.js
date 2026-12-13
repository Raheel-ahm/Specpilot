const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { connectDB, disconnectDB, getDBStatus } = require('../src/config/db');
const User = require('../src/models/User');
const Project = require('../src/models/Project');
const PasswordReset = require('../src/models/PasswordReset');
const ProjectInvitation = require('../src/models/ProjectInvitation');
const ProjectFile = require('../src/models/ProjectFile');
const ClientNotification = require('../src/models/ClientNotification');
const DocumentExtraction = require('../src/models/DocumentExtraction');
const DocumentExtractionSection = require('../src/models/DocumentExtractionSection');
const DocumentProcessingJob = require('../src/models/DocumentProcessingJob');
const RequirementCandidate = require('../src/models/RequirementCandidate');
const NlpProcessingJob = require('../src/models/NlpProcessingJob');

async function verifyDatabase() {
  try {
    await connectDB();

    const pingResult = await mongoose.connection.db.admin().ping();
    await Promise.all([
      User.init(),
      Project.init(),
      PasswordReset.init(),
      ProjectInvitation.init(),
      ProjectFile.init(),
      ClientNotification.init(),
      DocumentExtraction.init(),
      DocumentExtractionSection.init(),
      DocumentProcessingJob.init(),
      RequirementCandidate.init(),
      NlpProcessingJob.init(),
    ]);

    const status = getDBStatus();
    const collections = await mongoose.connection.db.listCollections().toArray();

    console.log('\n--- MongoDB Verification Summary ---');
    console.log(`Status       : ${status.state}`);
    console.log(`Atlas SRV    : ${status.isAtlas ? 'Yes (MongoDB Atlas)' : 'No (Standard MongoDB URI)'}`);
    console.log(`Host         : ${status.host}`);
    console.log(`Database     : ${status.dbName}`);
    console.log(`Admin Ping   : ${pingResult?.ok === 1 ? 'OK' : 'FAILED'}`);
    console.log(
      `Models Ready : User, Project, PasswordReset, ProjectInvitation, ProjectFile, ClientNotification, DocumentExtraction, DocumentExtractionSection, DocumentProcessingJob, RequirementCandidate, NlpProcessingJob`
    );
    console.log(
      `Collections  : ${collections.length ? collections.map((c) => c.name).join(', ') : '(created on first document insert)'}`
    );

    if (!status.isAtlas) {
      console.warn(
        '\n[Warning] MONGO_URI does not use mongodb+srv://. Ensure you have configured your MongoDB Atlas cluster URI in backend/.env.'
      );
    }

    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('\n[DB Verification Failed]', err.message);
    if (err.cause?.message && err.cause.message !== err.message) {
      console.error('[Underlying Error]', err.cause.message);
    }
    await disconnectDB().catch(() => {});
    process.exit(1);
  }
}

verifyDatabase();
