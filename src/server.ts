import app from "./app";
import { env } from "./config/env";
import { connectDB } from "./config/database";

async function startServer() {
  await connectDB();

  app.listen(env.PORT, () => {
    console.log(`Server running on port ${env.PORT}`);
  });

  setInterval(() => {
    fetch("https://api-norelix.onrender.com/api/health", {method: 'GET'})
  }, 1000 * 60 * 10);
}

startServer();