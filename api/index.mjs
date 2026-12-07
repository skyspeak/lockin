// Vercel function. Built by `pnpm --filter @workspace/api-server run build`
// (see vercel.json buildCommand); every /api/* request is rewritten here.
export { default } from "../artifacts/api-server/dist/vercel.mjs";
