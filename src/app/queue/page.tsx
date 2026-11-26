import { redirect } from 'next/navigation';

/** Legacy queue route — Projects is the Studio home. */
export default function QueueRedirectPage() {
  redirect('/projects');
}
