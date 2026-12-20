import http from "http";
import { Server } from "socket.io";
import app from "./app.js";
import { corsOptions } from "./config/cors.js";
import { connectDB } from "./config/db.js";
import initializeSocket from "./sockets/socket.js";

const PORT = process.env.PORT || 5000;

await connectDB();

const server = http.createServer(app);

const io = new Server(server, {
  cors: corsOptions,
});

initializeSocket(io);

server.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
