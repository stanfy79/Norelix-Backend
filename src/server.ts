import app from "./app";
import { env } from "./config/env";
import { startListener } from "./blockchain/listener";
import { connectDB } from "./config/database";

async function startServer() {
  await connectDB();

  app.listen(env.PORT, () => {
    console.log(`Server running on port ${env.PORT}`);

    startListener();
  });
}

startServer();