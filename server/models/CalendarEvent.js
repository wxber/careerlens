import mongoose from 'mongoose';
const { Schema } = mongoose;

const eventSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  roadmapItemId: { type: Schema.Types.ObjectId, ref: 'RoadmapItem', default: null },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  notes: { type: String, default: '', maxlength: 2000 },
  scheduledDate: { type: Date, required: true },
  durationMinutes: { type: Number, default: 60, min: 5, max: 720 },
  status: { type: String, enum: ['SCHEDULED', 'COMPLETED', 'SKIPPED'], default: 'SCHEDULED' },
  isCustom: { type: Boolean, default: false },
  // true once the user moved/edited it manually -> rebalancing must never touch it
  isPinned: { type: Boolean, default: false }
}, { timestamps: true });

eventSchema.index({ userId: 1, scheduledDate: 1 });
eventSchema.index({ userId: 1, roadmapItemId: 1 });

export const CalendarEvent = mongoose.model('CalendarEvent', eventSchema);
