import app from "./app";
import { env } from "./config/env";
import { startListener } from "./blockchain/listener";
import { connectDB } from "./config/database";
import cors from "cors";

async function startServer() {
  app.use(
    cors({
      origin: ["http://localhost:5173", "https://your-frontend-domain.com"],
      methods: ["GET", "POST", "PUT", "DELETE"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );
  await connectDB();

  app.listen(env.PORT, () => {
    console.log(`Server running on port ${env.PORT}`);

    startListener();
  });
}

startServer();