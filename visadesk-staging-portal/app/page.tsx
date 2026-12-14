import { redirect } from 'next/navigation';
import { getValidServerSession, hasSessionCookie } from '@/lib/server/visadesk-client';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await getValidServerSession();
  if (session) {
    redirect('/cases');
  }
  if (await hasSessionCookie()) {
    redirect('/api/portal/clear-session');
  }
  redirect('/login');
}
