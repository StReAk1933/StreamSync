import "dotenv/config";

const clientOrigins = [
  process.env.CLIENT_URL,
  "https://stream-sync-three.vercel.app",
  "http://localhost:5173",
].filter(Boolean);

export const corsOptions = {
  origin: process.env.CLIENT_URL ? clientOrigins : "*",
};
