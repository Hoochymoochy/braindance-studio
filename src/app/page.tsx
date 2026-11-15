import { redirect } from 'next/navigation';

/** Landing → Editor (primary workflow). */
export default function HomePage() {
  redirect('/editor');
}
