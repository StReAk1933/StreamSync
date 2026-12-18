import jwt from "jsonwebtoken";
import Message from "../models/Message.js";
import User from "../models/User.js";

const roomUsers = new Map();

const removeSocketFromRoom = (io, socket, leaveSocketRoom = true) => {
  const { roomCode, userName } = socket.data;
  if (!roomCode) {
    return;
  }

  if (leaveSocketRoom) {
    socket.leave(roomCode);
  }

  const users = roomUsers.get(roomCode);
  if (users?.delete(socket.id)) {
    io.to(roomCode).emit("user-left", { socketId: socket.id, userName });
    io.to(roomCode).emit("participants-updated", {
      participants: Array.from(users, ([socketId, name]) => ({
        socketId,
        userName: name,
      })),
    });

    if (users.size === 0) {
      roomUsers.delete(roomCode);
    }
  }

  socket.data.roomCode = null;
  console.log(`${userName || "User"} left room ${roomCode}`);
};

const initializeSocket = (io) => {
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string" || !token) {
      next(new Error("Authentication error"));
      return;
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        next(new Error("Authentication error"));
        return;
      }
      next(error);
      return;
    }

    if (!decoded || typeof decoded !== "object" || typeof decoded.id !== "string") {
      next(new Error("Authentication error"));
      return;
    }

    try {
      const user = await User.findById(decoded.id).select("name");
      if (!user) {
        next(new Error("Authentication error"));
        return;
      }

      socket.data.userId = user._id.toString();
      socket.data.userName = user.name;
      next();
    } catch (error) {
      if (error?.name === "CastError") {
        next(new Error("Authentication error"));
        return;
      }
      next(error);
    }
  });

  io.on("connection", (socket) => {
    console.log(`User connected: ${socket.id}`);

    socket.on("join-room", async (payload = {}) => {
      const roomCode = typeof payload.roomCode === "string" ? payload.roomCode.trim() : "";
      const userName = socket.data.userName;
      if (!roomCode || !userName) {
        return;
      }

      if (
        socket.data.roomCode === roomCode &&
        roomUsers.get(roomCode)?.has(socket.id)
      ) {
        return;
      }

      removeSocketFromRoom(io, socket);
      await socket.join(roomCode);

      const chatHistory = await Message.find({ roomCode })
        .sort({ createdAt: 1 })
        .limit(100)
        .lean();

      socket.emit("chat-history", chatHistory);

      socket.data.roomCode = roomCode;

      if (!roomUsers.has(roomCode)) {
        roomUsers.set(roomCode, new Map());
      }

      roomUsers.get(roomCode).set(socket.id, userName);

      const participants = Array.from(roomUsers.get(roomCode), ([socketId, name]) => ({
        socketId,
        userName: name,
      }));

      io.to(roomCode).emit("participants-updated", {
        participants,
      });

      socket.to(roomCode).emit("user-joined", {
        socketId: socket.id,
        userName,
        shouldInitiate: true,
      });

      console.log(`${userName} joined room ${roomCode}`);
      console.log("Participants:", participants);
    });

    socket.on("send-message", async ({ roomCode, message } = {}) => {
  const cleanRoom = typeof roomCode === "string" ? roomCode.trim() : "";
  const cleanText = typeof message === "string" ? message.trim() : "";

  if (!cleanRoom || !cleanText || socket.data.roomCode !== cleanRoom) {
    return;
  }

  try {
    const savedMessage = await Message.create({
      roomCode: cleanRoom,
      userName: socket.data.userName,
      message: cleanText,
    });

    io.to(cleanRoom).emit("receive-message", savedMessage);
  } catch (error) {
    console.error("Failed to save chat message:", error);
  }
});


    socket.on("webrtc-offer", ({ roomCode, offer, targetSocketId } = {}) => {
      if (
        socket.data.roomCode === roomCode &&
        offer &&
        typeof targetSocketId === "string" &&
        roomUsers.get(roomCode)?.has(targetSocketId)
      ) {
        io.to(targetSocketId).emit("webrtc-offer", {
          offer,
          fromSocketId: socket.id,
        });
      }
    });

    socket.on("webrtc-answer", ({ roomCode, answer, targetSocketId } = {}) => {
      if (
        socket.data.roomCode === roomCode &&
        answer &&
        typeof targetSocketId === "string" &&
        roomUsers.get(roomCode)?.has(targetSocketId)
      ) {
        io.to(targetSocketId).emit("webrtc-answer", {
          answer,
          fromSocketId: socket.id,
        });
      }
    });

    socket.on("webrtc-ice-candidate", ({ roomCode, candidate, targetSocketId } = {}) => {
      if (
        socket.data.roomCode === roomCode &&
        candidate &&
        typeof targetSocketId === "string" &&
        roomUsers.get(roomCode)?.has(targetSocketId)
      ) {
        io.to(targetSocketId).emit("webrtc-ice-candidate", {
          candidate,
          fromSocketId: socket.id,
        });
      }
    });

    socket.on("media-state", ({ roomCode, cameraOn, micOn } = {}) => {
      if (socket.data.roomCode !== roomCode) {
        return;
      }

      socket.to(roomCode).emit("media-state", {
        socketId: socket.id,
        userName: socket.data.userName,
        cameraOn: Boolean(cameraOn),
        micOn: Boolean(micOn),
      });
    });

    socket.on("leave-room", () => {
      removeSocketFromRoom(io, socket);
    });

    socket.on("disconnect", () => {
      const userName = socket.data.userName;
      removeSocketFromRoom(io, socket, false);
      console.log(`${userName || "User"} disconnected`);
    });
  });
};

export default initializeSocket;