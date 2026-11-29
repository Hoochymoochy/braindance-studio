import type { Metadata } from 'next';
import { LegalDoc } from '@/components/legal/LegalDoc';

export const metadata: Metadata = {
  title: 'Privacy Policy · Braindance Studio',
  description: 'Privacy Policy for Braindance Studio.',
};

export default function PrivacyPage() {
  return (
    <LegalDoc title="Privacy Policy" updated="November 29, 2026">
      <p>
        This Privacy Policy explains how Braindance Studio (“we”, “us”) collects,
        uses, and shares information when you use our website and creative
        tools.
      </p>

      <h2>1. Information we collect</h2>
      <ul>
        <li>
          <strong className="font-medium text-[var(--bd-text)]">Account data</strong>
          — email address and authentication identifiers when you sign in
          (via our auth provider).
        </li>
        <li>
          <strong className="font-medium text-[var(--bd-text)]">Content you provide</strong>
          — projects, media files, captions, templates, and settings you create
          or upload.
        </li>
        <li>
          <strong className="font-medium text-[var(--bd-text)]">Connected platforms</strong>
          — when you connect TikTok (or another platform), we receive tokens and
          profile identifiers (such as open_id / display name) needed to publish
          on your behalf. We do not receive your TikTok password.
        </li>
        <li>
          <strong className="font-medium text-[var(--bd-text)]">Technical data</strong>
          — basic logs such as IP address, device/browser type, and request
          metadata used for security and reliability.
        </li>
      </ul>

      <h2>2. How we use information</h2>
      <ul>
        <li>Provide, secure, and improve the Service</li>
        <li>Authenticate you and isolate your projects</li>
        <li>Process and export your media at your request</li>
        <li>
          Publish to platforms you connect, using only the scopes you authorize
        </li>
        <li>Respond to support requests and enforce our Terms</li>
      </ul>

      <h2>3. Sharing</h2>
      <p>We share information only as needed to run the Service:</p>
      <ul>
        <li>
          <strong className="font-medium text-[var(--bd-text)]">Infrastructure providers</strong>
          — e.g. hosting, database/auth (such as Supabase), and media processing
        </li>
        <li>
          <strong className="font-medium text-[var(--bd-text)]">Platform APIs you connect</strong>
          — e.g. TikTok Content Posting / Login Kit when you choose to connect
          and publish
        </li>
        <li>When required by law or to protect rights and safety</li>
      </ul>
      <p>We do not sell your personal information.</p>

      <h2>4. Retention</h2>
      <p>
        We retain account and project data while your account is active and as
        needed for the Service. You may delete projects or disconnect platforms
        (for example, disconnect TikTok in Settings). You may request account
        deletion by contacting us.
      </p>

      <h2>5. Security</h2>
      <p>
        We use industry-standard measures appropriate to our Service, including
        encrypted transport (HTTPS) and restricted access to credentials. No
        method of transmission or storage is 100% secure.
      </p>

      <h2>6. Your choices</h2>
      <ul>
        <li>Update or delete projects and exports within the product</li>
        <li>Disconnect third-party accounts in Settings</li>
        <li>
          Contact us to request access, correction, or deletion of personal data
          we hold about you, subject to applicable law
        </li>
      </ul>

      <h2>7. Children</h2>
      <p>
        The Service is not directed to children under 13 (or the minimum age
        required in your region). We do not knowingly collect personal
        information from children.
      </p>

      <h2>8. International users</h2>
      <p>
        The Service may be operated from servers in jurisdictions different from
        yours. By using the Service you understand your information may be
        processed in those locations.
      </p>

      <h2>9. Changes</h2>
      <p>
        We may update this Privacy Policy from time to time. The “Last updated”
        date at the top will change when we do. Continued use of the Service
        after an update means you accept the revised policy.
      </p>

      <h2>10. Contact</h2>
      <p>
        Privacy questions:{' '}
        <a href="mailto:legal@braindance.live">legal@braindance.live</a>
        . Replace this address with your real Studio support inbox before
        submitting the TikTok app for audit if needed.
      </p>
    </LegalDoc>
  );
}
