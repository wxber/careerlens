import mongoose from 'mongoose';
const { Schema } = mongoose;

export const PROFICIENCY = ['NONE', 'BEGINNER', 'INTERMEDIATE', 'ADVANCED'];

const userSchema = new Schema({
  fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['USER', 'ADMIN'], default: 'USER' },
  isActive: { type: Boolean, default: true },
  targetRoleId: { type: Schema.Types.ObjectId, ref: 'Role', default: null },
  region: { type: String, default: 'Global' },
  weeklyStudyHours: { type: Number, default: 10, min: 1, max: 80 },
  timezone: { type: String, default: 'UTC' },
  skills: [{
    _id: false,
    skillId: { type: Schema.Types.ObjectId, ref: 'Skill', required: true },
    proficiency: { type: String, enum: PROFICIENCY, default: 'BEGINNER' }
  }],
  savedArticles: [{ type: Schema.Types.ObjectId, ref: 'Article' }]
}, { timestamps: true });

userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ createdAt: -1 });

userSchema.methods.toSafeJSON = function () {
  const o = this.toObject();
  delete o.passwordHash;
  delete o.__v;
  return o;
};

export const User = mongoose.model('User', userSchema);
