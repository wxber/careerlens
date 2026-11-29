import mongoose from 'mongoose';

const syncSchema = new mongoose.Schema({
  platform: { type: String, enum: ['UDEMY', 'COURSERA', 'ALL'], required: true },
  queriedSkills: [String],
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null },
  insertedCount: { type: Number, default: 0 },
  updatedCount: { type: Number, default: 0 },
  failedCount: { type: Number, default: 0 },
  status: { type: String, enum: ['RUNNING', 'SUCCESS', 'PARTIAL', 'FAILED', 'FALLBACK'], default: 'RUNNING' },
  errorSummary: { type: String, default: '' }
}, { timestamps: true });

syncSchema.index({ startedAt: -1 });
syncSchema.index({ platform: 1, startedAt: -1 });

export const SyncHistory = mongoose.model('SyncHistory', syncSchema);
