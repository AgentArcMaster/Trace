# Deploy TRACE to Vercel

1. Import the GitHub repository at its root and use the Other framework preset.
2. Deploy the main branch. Vercel reads [vercel.json](../vercel.json), runs the client build and publishes only `dist/web` as static files. Use Node.js 22.13 or later. No credentials are needed for IRIS or analysis.
3. Visit `/workspace` and `/connections`. Recalculate a scenario and check that the results update. Use `npm test` to exercise both functions locally.

## Runtime and storage

Two functions serve the synthetic examples at `GET /api/v1/demo` and the JavaScript engine at `POST /api/v1/analyse`. The [deployment ignore list](../.vercelignore) excludes the Python entry point and its dependencies. FastAPI and SQLite remain available locally for the full case API.

The Vercel site is a public research prototype. Use synthetic ledgers only. Uploaded data goes to the function for analysis. Saved cases and receipt checks stay in browser storage for that origin. Export any needed reports before clearing site data or changing domains. No saved-case database is shared with other visitors.

The standalone Worker's optional password binding does not gate this Vercel site. For private deployments, configure Vercel Deployment Protection for the whole project and enforce deployment-wide request limits.
