import crypto from "crypto";
import Room from "../models/Room.js";

const getAuthenticatedUserId = (req, res) => {
  const userId = req.user?._id || req.user?.id;
  if (!userId) {
    res.status(401).json({
      success: false,
      message: "Unauthorized",
    });
    return null;
  }
  return userId;
};

const createRoom = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req, res);
    if (!userId) {
      return;
    }

    const { name } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Room name is required",
      });
    }

    const roomCode = crypto.randomBytes(3).toString("hex").toUpperCase();

    const room = await Room.create({
      name,
      roomCode,
      host: userId,
      participants: [userId],
    });

    return res.status(201).json({
      success: true,
      message: "Room created successfully",
      room,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const getRooms = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req, res);
    if (!userId) {
      return;
    }

    const rooms = await Room.find({
      isActive: true,
      $or: [{ host: userId }, { participants: userId }],
    })
      .populate("host", "name email")
      .populate("participants", "name email");

    return res.status(200).json({
      success: true,
      rooms,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const getRoom = async (req, res) => {
  try {
    if (!getAuthenticatedUserId(req, res)) {
      return;
    }

    const { roomCode } = req.params;

    const room = await Room.findOne({
      roomCode,
      isActive: true,
    })
      .populate("host", "name email")
      .populate("participants", "name email");

    if (!room) {
      return res.status(404).json({
        success: false,
        message: "Room not found",
      });
    }

    return res.status(200).json({
      success: true,
      room,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const joinRoom = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req, res);
    if (!userId) {
      return;
    }

    const { roomCode } = req.body;

    if (!roomCode) {
      return res.status(400).json({
        success: false,
        message: "Room code is required",
      });
    }

    const existingRoom = await Room.findOne({
      roomCode,
      isActive: true,
    });

    if (!existingRoom) {
      return res.status(404).json({
        success: false,
        message: "Room not found",
      });
    }

    if (existingRoom.participants.some(
      (participant) => participant.toString() === userId.toString()
    )) {
      return res.status(400).json({
        success: false,
        message: "User already in room",
      });
    }

    const room = await Room.findOneAndUpdate(
      { _id: existingRoom._id, isActive: true },
      { $addToSet: { participants: userId } },
      { new: true }
    );

    if (!room) {
      return res.status(404).json({
        success: false,
        message: "Room not found",
      });
    }

    await room.populate("host", "name email");
    await room.populate("participants", "name email");

    return res.status(200).json({
      success: true,
      message: "Joined room successfully",
      room,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const leaveRoom = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req, res);
    if (!userId) {
      return;
    }

    const { roomCode } = req.body;

    if (!roomCode) {
      return res.status(400).json({
        success: false,
        message: "Room code is required",
      });
    }

    const room = await Room.findOne({
      roomCode,
      isActive: true,
    });

    if (!room) {
      return res.status(404).json({
        success: false,
        message: "Room not found",
      });
    }

    const isParticipant = room.participants.some(
      (participant) => participant.toString() === userId.toString()
    );

    if (!isParticipant) {
      return res.status(400).json({
        success: false,
        message: "User is not in this room",
      });
    }

    room.participants = room.participants.filter(
      (participant) => participant.toString() !== userId.toString()
    );

    await room.save();

    await room.populate("host", "name email");
    await room.populate("participants", "name email");

    return res.status(200).json({
      success: true,
      message: "Left room successfully",
      room,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

export {
  createRoom,
  getRooms,
  getRoom,
  joinRoom,
  leaveRoom,
};