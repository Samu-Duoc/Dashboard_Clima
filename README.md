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

The `/monitor-robot` page reads only the public, fleet-wide summary from
`GET /api/monitor-robot/v1/summary`. It contains aggregate device connection
counts, rounded CPU/RAM averages, and aggregate execution counts. Device counts
are suppressed when fewer than five devices are provisioned; each CPU/RAM
average is suppressed when fewer than five devices contribute a value. The
response does not expose device identifiers, names, timestamps, individual
samples, incidents, alerts, or execution/job history. Configure the server-side
API URL locally in `.env.local` or in Vercel Project Settings:

```text
API_BASE_URL=<public FastAPI base URL>
```

Next.js proxies the public summary through the same-origin
`/api/monitor-robot/summary` route. `API_BASE_URL` must be reachable by the
server runtime (for local development, `http://127.0.0.1:8001`). The detailed
device, metric-history, and incident endpoints remain protected in FastAPI and
are not used by the public Dashboard. Mini Agent write requests continue to use
their device credential.

CPU/RAM historical samples are still stored by accepted heartbeats and remain
available only through the protected detail endpoint. Apply the versioned
additive migration in `Api_clima/database/migrations` before enabling that
endpoint for an authorized caller.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
