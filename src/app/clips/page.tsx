import { redirect } from 'next/navigation';

/** Legacy Clips route — Library is the Studio surface. */
export default function ClipsPage() {
  redirect('/library');
}
