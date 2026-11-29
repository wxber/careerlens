import mongoose from 'mongoose';
const { Schema } = mongoose;

const phaseSchema = new Schema({
  roleId: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
  phaseNumber: { type: Number, required: true, min: 1, max: 4 },
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  unlockThresholdPct: { type: Number, default: 80, min: 0, max: 100 },
  requiresGithubRepo: { type: Boolean, default: false }
}, { timestamps: true });

phaseSchema.index({ roleId: 1, phaseNumber: 1 }, { unique: true });

export const RoadmapPhase = mongoose.model('RoadmapPhase', phaseSchema);
