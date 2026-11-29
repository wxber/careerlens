import mongoose from 'mongoose';

export const PLATFORMS = ['UDEMY', 'COURSERA', 'OFFICIAL_DOCS', 'PRACTICE_SITE'];

const courseSchema = new mongoose.Schema({
  externalId: { type: String, default: '' },
  platform: { type: String, enum: PLATFORMS, required: true },
  title: { type: String, required: true, trim: true },
  instructorOrPartner: { type: String, default: '' },
  courseUrl: { type: String, required: true, unique: true, trim: true },
  rating: { type: Number, min: 0, max: 5, default: null },
  reviewCount: { type: Number, min: 0, default: null },
  difficulty: { type: String, enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ALL_LEVELS'], default: 'ALL_LEVELS' },
  isFree: { type: Boolean, default: false },
  priceLabel: { type: String, default: '' },
  durationHours: { type: Number, min: 0, default: null },
  matchedSkillTags: [{ type: String, lowercase: true, trim: true }],
  isFeatured: { type: Boolean, default: false },
  // 'LIVE' = fetched from an authorized API/page; 'FALLBACK' = curated catalog, not live-verified
  dataSource: { type: String, enum: ['LIVE', 'FALLBACK', 'MANUAL'], default: 'MANUAL' },
  lastSyncedAt: { type: Date, default: null }
}, { timestamps: true });

courseSchema.index({ platform: 1, externalId: 1 });
courseSchema.index({ matchedSkillTags: 1 });
courseSchema.index({ platform: 1, difficulty: 1, isFree: 1 });
courseSchema.index({ title: 'text', instructorOrPartner: 'text' });

export const Course = mongoose.model('Course', courseSchema);
