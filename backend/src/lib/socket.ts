import http from "http";
import express from "express";
import jwt from "jsonwebtoken";
import { parseCookie } from "cookie";
import { Server, Socket } from "socket.io";
import Group from "../models/group.model.js";

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: process.env.FRONTEND_URL, credentials: true },
});

// Every tab a user has open joins this room, so events reach all of them.
const userRoom = (userId: string) => `user:${userId}`;

// userId -> number of open sockets
const onlineUsers = new Map<string, number>();

const broadcastOnlineUsers = () =>
  io.emit("getOnlineUsers", [...onlineUsers.keys()]);

export const emitToUser = (userId: string, event: string, payload: unknown) =>
  io.to(userRoom(userId)).emit(event, payload);

// Stops a removed member's open tabs from receiving further group messages.
export const removeUserFromGroupRoom = (userId: string, groupId: string) =>
  io.in(userRoom(userId)).socketsLeave(groupId);

// The user id comes from the signed cookie, never from anything the client claims.
io.use((socket, next) => {
  try {
    const token = parseCookie(socket.handshake.headers.cookie ?? "").jwt;
    if (!token) throw new Error("missing token");
    const { userId } = jwt.verify(token, process.env.JWT_SECRET as string) as {
      userId: string;
    };
    socket.data.userId = userId;
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
});

io.on("connection", (socket: Socket) => {
  const userId: string = socket.data.userId;

  socket.join(userRoom(userId));
  onlineUsers.set(userId, (onlineUsers.get(userId) ?? 0) + 1);
  broadcastOnlineUsers();

  socket.on("disconnect", () => {
    const remaining = (onlineUsers.get(userId) ?? 1) - 1;
    if (remaining > 0) onlineUsers.set(userId, remaining);
    else onlineUsers.delete(userId);
    broadcastOnlineUsers();
  });

  for (const event of ["typing", "stop_typing"]) {
    socket.on(event, (data?: { toUserId?: string }) => {
      if (typeof data?.toUserId !== "string") return;
      emitToUser(data.toUserId, event, { fromUserId: userId });
    });
  }

  for (const event of ["group_typing", "group_stop_typing"]) {
    socket.on(event, (data?: { groupId?: string }) => {
      const groupId = data?.groupId;
      if (typeof groupId !== "string" || !socket.rooms.has(groupId)) return;
      socket.to(groupId).emit(event, { fromUserId: userId, groupId });
    });
  }

  socket.on("join_group", async (data?: { groupId?: string }) => {
    const groupId = data?.groupId;
    if (typeof groupId !== "string") return;
    try {
      const isMember = await Group.exists({ _id: groupId, members: userId });
      if (isMember) socket.join(groupId);
    } catch (error) {
      console.error("join_group failed:", (error as Error).message);
    }
  });
});

export { io, app, server };
