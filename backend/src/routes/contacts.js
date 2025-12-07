// src/routes/contacts.js
import { Router } from "express";
import { Contact } from "../models/Contact.js";

const router = Router();

// Node 18+ has global fetch; if not, install node-fetch and import it.

/**
 * POST /api/contacts
 * Upsert by profileUrl, then async Gemini summary.
 */
router.post("/", async (req, res) => {
  try {
    const {
      profileUrl,
      name = "",
      bio = "",
      company = "",
      email,
      phoneNumber = "",
      tags = [],
      customFields = []
    } = req.body || {};

    if (!profileUrl || !email) {
      return res.status(400).json({
        message: "profileUrl and email are required."
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        message: "Invalid email format."
      });
    }

    const update = {
      profileUrl,
      name,
      bio,
      company,
      email,
      phoneNumber,
      tags: Array.isArray(tags) ? tags : [],
      customFields: Array.isArray(customFields) ? customFields : []
    };

    // Upsert by profileUrl
    const contact = await Contact.findOneAndUpdate(
      { profileUrl },
      { $set: update },
      {
        upsert: true,
        new: true
      }
    );

    // Respond fast to frontend
    res.status(200).json({
      message: "Contact saved (created or updated) successfully.",
      contactId: contact._id
    });

    // Fire-and-forget Gemini summary in background
    queueMicrotask(() => generateAndSaveSummary(contact._id));
  } catch (error) {
    console.error("Error saving contact:", error);
    return res.status(500).json({
      message: "Internal server error."
    });
  }
});

/**
 * Optional: GET /api/contacts?profileUrl=...
 */
router.get("/", async (req, res) => {
  try {
    const { profileUrl } = req.query;
    const query = {};

    if (profileUrl) {
      query.profileUrl = profileUrl;
    }

    const contacts = await Contact.find(query)
      .sort({ createdAt: -1 })
      .limit(100);

    res.json(contacts);
  } catch (error) {
    console.error("Error fetching contacts:", error);
    res.status(500).json({ message: "Internal server error." });
  }
});

export default router;

/**
 * Use Gemini API to generate a short summary and save it.
 */
async function generateAndSaveSummary(contactId) {
  try {
    const contact = await Contact.findById(contactId);
    if (!contact) return;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.warn("GEMINI_API_KEY not set; skipping summary generation.");
      return;
    }

    const promptText = [
      "You are a concise assistant that summarizes LinkedIn profiles for outreach.",
      "Given this data, write a short 2–3 sentence summary of this person.",
      "",
      `Name: ${contact.name || "N/A"}`,
      `Headline/Bio: ${contact.bio || "N/A"}`,
      `Company: ${contact.company || "N/A"}`,
      `Email: ${contact.email || "N/A"}`,
      `Tags: ${(contact.tags || []).join(", ") || "N/A"}`,
      `Custom fields: ${(contact.customFields || []).join(" | ") || "N/A"}`,
      "",
      "Focus on role, company, and how they might be relevant to outreach. Do not invent details."
    ].join("\n");

    const url =
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=" +
      encodeURIComponent(apiKey);

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: promptText }]
          }
        ]
      })
    });

    if (!response.ok) {
      console.error("Gemini API error:", await response.text());
      return;
    }

    const data = await response.json();
    const summary =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";

    if (!summary) {
      console.warn("Gemini returned empty summary");
      return;
    }

    contact.summary = summary;
    await contact.save();
    console.log(`Summary saved for contact ${contact._id.toString()}`);
  } catch (err) {
    console.error("Failed to generate/save summary:", err);
  }
}
