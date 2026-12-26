// Vercel serverless entry: mounts the Express app (bundled to
// dist/app.mjs by `npm run build`) without listen(). Static frontend
// is served by Vercel from dist/public; /api/* rewrites here.
import { createApp } from "../dist/app.mjs";

const { app } = createApp();

export default app;
