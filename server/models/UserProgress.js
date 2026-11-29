import mongoose from 'mongoose';
const { Schema } = mongoose;

const progressSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  roleId: { type: Schema.Types.ObjectId, ref: 'Role', default: null },
  completedItemIds: [{ type: Schema.Types.ObjectId, ref: 'RoadmapItem' }],
  phaseGates: [{
    _id: false,
    phaseId: { type: Schema.Types.ObjectId, ref: 'RoadmapPhase', required: true },
    githubRepoUrl: { type: String, default: '' },
    isUnlocked: { type: Boolean, default: false },
    isPassed: { type: Boolean, default: false },
    passedAt: { type: Date, default: null }
  }]
}, { timestamps: { createdAt: true, updatedAt: true } });

export const UserProgress = mongoose.model('UserProgress', progressSchema);
