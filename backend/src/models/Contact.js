// src/models/Contact.js
import mongoose from "mongoose";

const contactSchema = new mongoose.Schema(
  {
    profileUrl: {
      type: String,
      required: true,
      trim: true,
      unique: true
    },
    name: {
      type: String,
      trim: true
    },
    bio: {
      type: String,
      trim: true
    },
    company: {
      type: String,
      trim: true
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    phoneNumber: {
      type: String,
      trim: true
    },
    tags: {
      type: [String],
      default: []
    },
    customFields: {
      type: [String],
      default: []
    },
    // Gemini-generated summary
    summary: {
      type: String,
      trim: true
    }
  },
  {
    timestamps: true
  }
);

contactSchema.index({ email: 1 });
contactSchema.index({ profileUrl: 1 });

export const Contact = mongoose.model("Contact", contactSchema);
