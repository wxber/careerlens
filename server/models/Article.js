import mongoose from 'mongoose';

const articleSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  summary: { type: String, default: '' },
  keyTakeaways: [String],
  verdict: { type: String, enum: ['READ', 'SKIM', 'SKIP'], required: true },
  verdictReason: { type: String, default: '' },
  targetRoleSlug: { type: String, default: '', lowercase: true },
  sourceName: { type: String, default: '' },
  sourceUrl: { type: String, required: true, unique: true, trim: true },
  readTimeMinutes: { type: Number, min: 1, default: 5 },
  isPublished: { type: Boolean, default: false }
}, { timestamps: true });

articleSchema.index({ isPublished: 1, verdict: 1, createdAt: -1 });
articleSchema.index({ targetRoleSlug: 1 });

export const Article = mongoose.model('Article', articleSchema);
