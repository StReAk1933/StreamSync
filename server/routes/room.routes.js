import express from "express";
import {
  createRoom,
  getRooms,
  getRoom,
  joinRoom,
  leaveRoom,
} from "../controllers/room.controller.js";
import protect from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/", protect, createRoom);
router.get("/", protect, getRooms);
router.get("/:roomCode", protect, getRoom);
router.post("/join", protect, joinRoom);
router.post("/leave", protect, leaveRoom);

export default router;