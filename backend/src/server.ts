import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";

import { connectDB } from "./lib/db.js";
import authRoutes from "./routes/auth.route.js";
import messageRoutes from "./routes/message.route.js";
import groupRoutes from "./routes/group.routes.js";
import { app, server } from "./lib/socket.js";

for (const name of ["MONGODB_URI", "JWT_SECRET"]) {
  if (!process.env[name]) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
}

const PORT = process.env.PORT || 3000;

// Images arrive as base64 inside JSON, so the default 100kb limit is too small.
app.use(express.json({ limit: "8mb" }));
app.use(cookieParser());
app.use(cors({ origin: process.env.FRONTEND_URL, credentials: true }));

app.use("/api/auth", authRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/groups", groupRoutes);

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

await connectDB();
server.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
