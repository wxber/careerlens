import mongoose from 'mongoose';
const { Schema } = mongoose;

const salary = { _id: false, min: Number, max: Number, currency: { type: String, default: 'USD' } };
const pct = { type: Number, min: 0, max: 100 };

const roleSchema = new Schema({
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  title: { type: String, required: true, trim: true },
  category: { type: String, required: true, trim: true },
  summary: { type: String, default: '' },
  demandLevel: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH'], default: 'MEDIUM' },
  outlook5Yr: { type: String, default: '' },
  entryLevelNote: { type: String, default: '' },
  salaryRanges: {
    global: salary, mena: salary, northAmerica: salary, europe: salary, remote: salary
  },
  regionalDemand: { northAmerica: pct, europe: pct, mena: pct, southAsia: pct, remote: pct },
  jobDescriptionSummary: { type: String, default: '' },
  coreTechTags: [String],
  sources: [{ _id: false, name: String, url: String }],
  // Honest labelling of how market figures were produced (editorial index vs. sourced statistic)
  dataDisclosure: { type: String, default: '' },
  isPublished: { type: Boolean, default: false }
}, { timestamps: true });

roleSchema.index({ isPublished: 1, title: 1 });
roleSchema.index({ title: 'text', summary: 'text' });

export const Role = mongoose.model('Role', roleSchema);
