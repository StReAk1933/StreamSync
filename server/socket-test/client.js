import { io } from "socket.io-client";

const socket = io("http://localhost:5000", {
  auth: { token: process.env.SOCKET_TEST_TOKEN },
});

const roomCode = process.argv[2] || "AE9ECC";

socket.on("connect", () => {
  console.log(`Connected: ${socket.id}`);

  socket.emit("join-room", { roomCode });
});

socket.on("connect_error", (error) => {
  console.error(`Connection failed: ${error.message}`);
});

socket.on("user-joined", ({ userName }) => {
  console.log(`${userName} joined the room`);
});

socket.on("chat-history", (messages) => {
  console.log("\n--- Chat History ---");

  messages.forEach((message) => {
    console.log(`${message.userName}: ${message.message}`);
  });

  console.log("--------------------\n");
});

socket.on("receive-message", ({ userName, message, timestamp }) => {
  console.log(`[${timestamp}] ${userName}: ${message}`);
});

socket.on("user-left", ({ userName }) => {
  console.log(`${userName} left the room`);
});

socket.on("participants-updated", ({ participants }) => {
  console.log("Current participants:", participants);
});

socket.on("disconnect", () => {
  console.log("Disconnected");
});

process.stdin.on("data", (data) => {
  const message = data.toString().trim();

  if (!message) {
    return;
  }

  socket.emit("send-message", {
    roomCode,
    message,
  });
});