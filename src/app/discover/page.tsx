import { redirect } from 'next/navigation';

/** Discovery removed — use the Editor instead. */
export default function DiscoverRedirectPage() {
  redirect('/editor');
}
