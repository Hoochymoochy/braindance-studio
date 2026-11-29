import type { Metadata } from 'next';
import { LegalDoc } from '@/components/legal/LegalDoc';

export const metadata: Metadata = {
  title: 'Terms of Service · Braindance Studio',
  description: 'Terms of Service for Braindance Studio.',
};

export default function TermsPage() {
  return (
    <LegalDoc title="Terms of Service" updated="November 29, 2026">
      <p>
        These Terms of Service (“Terms”) govern your access to and use of
        Braindance Studio (the “Service”), a creative workspace for turning
        long-form DJ sets, performances, and related media into short-form
        video content.
      </p>
      <p>
        By creating an account or using the Service, you agree to these Terms.
        If you do not agree, do not use the Service.
      </p>

      <h2>1. The Service</h2>
      <p>
        Braindance Studio lets you upload or import media you own or are
        authorized to use, edit clips, apply branding and templates, export
        videos, and optionally connect third-party platforms (such as TikTok)
        to publish content through their official APIs.
      </p>

      <h2>2. Your account</h2>
      <p>
        You are responsible for the activity on your account and for keeping
        your login credentials secure. You must provide accurate information
        and be at least 18 years old (or the age of digital consent in your
        jurisdiction) to use the Service.
      </p>

      <h2>3. Your content</h2>
      <ul>
        <li>
          You retain ownership of media, captions, and other content you submit
          (“Your Content”).
        </li>
        <li>
          You grant us a limited license to host, process, transcode, and
          display Your Content solely to operate and improve the Service for
          you.
        </li>
        <li>
          You represent that you have all rights needed to use and publish Your
          Content, including music, video, logos, and likenesses, and that Your
          Content does not infringe others’ rights or violate applicable law.
        </li>
      </ul>

      <h2>4. Third-party platforms</h2>
      <p>
        If you connect TikTok or another platform, you authorize us to act on
        your behalf using the permissions you grant through that platform’s
        OAuth / Login Kit flow. Your use of those platforms remains subject to
        their own terms and policies. We do not control TikTok or other
        third-party services.
      </p>

      <h2>5. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>Upload unlawful, infringing, or deceptive content</li>
        <li>Attempt to bypass security, scrape, or abuse the Service</li>
        <li>Use the Service to spam or manipulate platform recommendation systems</li>
        <li>Misrepresent your identity or affiliation when publishing</li>
      </ul>

      <h2>6. Availability and changes</h2>
      <p>
        We may modify, suspend, or discontinue features at any time. We may
        update these Terms; continued use after changes become effective
        constitutes acceptance of the updated Terms. The “Last updated” date
        above will change when we revise this page.
      </p>

      <h2>7. Disclaimers</h2>
      <p>
        The Service is provided “as is” without warranties of any kind, to the
        fullest extent permitted by law. We do not guarantee uninterrupted
        availability, successful publishes to third-party platforms, or any
        particular performance outcome for your content.
      </p>

      <h2>8. Limitation of liability</h2>
      <p>
        To the fullest extent permitted by law, Braindance Studio and its
        operators will not be liable for indirect, incidental, special,
        consequential, or punitive damages, or for loss of profits, data, or
        goodwill arising from your use of the Service.
      </p>

      <h2>9. Contact</h2>
      <p>
        Questions about these Terms:{' '}
        <a href="mailto:legal@braindance.live">legal@braindance.live</a>
        . If you use a different public support address for Studio, update this
        page before relying on it in platform reviews.
      </p>
    </LegalDoc>
  );
}
