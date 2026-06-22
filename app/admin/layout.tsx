// All /admin/* routes are client-rendered, auth-gated dashboards that fetch
// live data on mount. None of them should ever be statically prerendered at
// build time — there's no admin session or live API to call during
// `next build`, which previously caused build failures like:
//   TypeError: Cannot read properties of null (reading 'meta')
export const dynamic = 'force-dynamic';

export default function AdminLayout({ children }) {
  return children;
}
