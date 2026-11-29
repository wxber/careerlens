import mongoose from 'mongoose';

export const SKILL_CATEGORIES = ['Backend', 'Database', 'Frontend', 'DevOps', 'AI/ML', 'Data'];

const skillSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, enum: SKILL_CATEGORIES, required: true }
}, { timestamps: true });

skillSchema.index({ category: 1, name: 1 });

export const Skill = mongoose.model('Skill', skillSchema);
