// src/server.js
import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import { ServerApiVersion } from "mongodb";
import cors from "cors";
import contactsRouter from "./routes/contacts.js";

const app = express();

app.use(express.json());
app.use(cors({ origin: "*" }));
app.use("/api/contacts", contactsRouter);
app.get("/health", (_req, res) => res.json({ status: "ok" }));

const PORT = process.env.PORT || 4000;
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error("Missing MONGODB_URI in environment variables.");
  process.exit(1);
}

mongoose
  .connect(MONGODB_URI, {
    // pass Stable API options through to the underlying driver
    serverApi: {
      version: ServerApiVersion.v1,
      strict: true,
      deprecationErrors: true,
    },
    // any other mongoose options you need
  })
  .then(() => {
    console.log("Connected to MongoDB Atlas (mongoose)");
    app.listen(PORT, () => console.log(`Server is running on port ${PORT}`));
  })
  .catch((error) => {
    console.error("Failed to connect to MongoDB:", error);
    process.exit(1);
  });
