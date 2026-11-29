import mongoose from 'mongoose';
const { Schema } = mongoose;

export const ITEM_TYPES = ['LEARN', 'PRACTICE', 'CHECK', 'BUILD'];

const itemSchema = new Schema({
  phaseId: { type: Schema.Types.ObjectId, ref: 'RoadmapPhase', required: true },
  roleId: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
  skillId: { type: Schema.Types.ObjectId, ref: 'Skill', default: null },
  title: { type: String, required: true, trim: true },
  itemType: { type: String, enum: ITEM_TYPES, default: 'LEARN' },
  primaryResourceName: { type: String, default: '' },
  primaryResourceUrl: { type: String, default: '' },
  estimatedHours: { type: Number, default: 2, min: 0.25, max: 200 },
  orderIndex: { type: Number, default: 0 },
  quizQuestions: [{
    _id: false,
    question: { type: String, required: true },
    options: { type: [String], validate: (v) => v.length >= 2 },
    correctIndex: { type: Number, required: true, min: 0 }
  }],
  projectBrief: { type: String, default: '' }
}, { timestamps: true });

itemSchema.index({ phaseId: 1, orderIndex: 1 });
itemSchema.index({ roleId: 1 });
itemSchema.index({ skillId: 1 });

export const RoadmapItem = mongoose.model('RoadmapItem', itemSchema);
