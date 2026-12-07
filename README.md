## MeteoStream

Dashboard Next.js conectado a FastAPI y Neon PostgreSQL.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Mini Agente

The `/monitor-robot` page reads device heartbeat/status, CPU/RAM samples,
incidents, and the existing execution and job histories from FastAPI. The
histories remain independent. Configure these server-side environment
variables locally in `.env.local` or in Vercel Project Settings:

```text
API_BASE_URL=<public FastAPI base URL>
MONITOR_READ_API_TOKEN=<provisioned user credential with monitor:read>
```

Do not use a `NEXT_PUBLIC_` prefix for the credential. Next.js route handlers
forward it to FastAPI as `X-Monitor-User-Token`; browser code only calls the
same-origin proxy routes. `API_BASE_URL` must be reachable by the server runtime
(for local development, `http://127.0.0.1:8001`).

For temporary local testing without credentials, set
`MONITOR_LOCAL_TEST_MODE=1` in the local Dashboard, FastAPI, and Mini Agent
environments and use `http://127.0.0.1:8001`. The Dashboard bypass is disabled
in production and refuses non-loopback HTTP targets; FastAPI independently
accepts unauthenticated monitor requests only from loopback. Do not enable this
mode on a publicly reachable API.

CPU/RAM historical samples are stored by accepted heartbeats. Apply the
versioned additive migration in `Api_clima/database/migrations` before enabling
that endpoint on a FastAPI deployment.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
