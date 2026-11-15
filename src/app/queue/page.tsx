import { redirect } from 'next/navigation';

/** Library removed — editing lives in the Editor. */
export default function QueueRedirectPage() {
  redirect('/editor');
}
