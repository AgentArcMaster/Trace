# Deploy TRACE to Vercel

TRACE runs on Vercel as a FastAPI serverless function with the existing frontend served as static files.

## Deploy

1. Import the repository into Vercel.
2. Select the branch to deploy.
3. Keep the project root at the repository root.
4. Deploy with the included `vercel.json`. No build command is required.

The API is available under `/api/v1`. The landing page is served at `/`.

## Limits

Case snapshots use SQLite, and Vercel functions have ephemeral local storage. Saved cases are temporary per instance. Persistent multi-user cases require a managed database and authentication.

Use synthetic records only. Add hosting-level authentication before exposing the service. SciPy and scikit-learn can increase cold-start time and deployment size. If Vercel limits are exceeded, use the existing JavaScript hosted worker for analysis and keep Vercel for static assets.
