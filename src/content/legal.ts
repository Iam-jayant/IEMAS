/**
 * In-app legal documents.
 *
 * RELEASE BLOCKER: these texts describe what the app actually does with data
 * (verified against the code on 2026-12-11) but have NOT been reviewed by a
 * lawyer. Legal must review and fill in the operator details marked
 * [OPERATOR] before a public store submission. See docs/RELEASE_CHECKLIST.md.
 * Keep them in sync with docs/SECURITY.md when data handling changes.
 */
export const LEGAL_UPDATED = '11 December 2026';

export const LEGAL: Record<'privacy' | 'terms', { title: string; body: string }> = {
  privacy: {
    title: 'Privacy policy',
    body: `# What LEM collects

LEM shows energy data from your plant's meters. To do that it handles:

- **Your work email and account ID**, to sign you in. Your plant administrator creates the account.
- **A push token for this phone**, only if you turn on push alerts. It lets the server send alerts to this device and is deleted when you sign out or turn push off.
- **Your notification settings and time zone**, stored with the push token so quiet hours work.
- **Who acknowledged or dismissed an alert**, recorded by the plant system.

# What stays on your phone

- Your sign-in session, kept in the phone's encrypted keychain.
- Up to 24 hours of plant data for offline use. It is deleted when you sign out.
- Your settings. Assistant conversations are not saved at all.

# What LEM does not do

- No advertising and no ad identifiers.
- No analytics or tracking of how you use the app.
- No selling or sharing of your data with third parties.
- No location, contacts, camera or microphone access.

# Processors

Plant data and accounts are hosted by your plant's IEMAS service and its database provider. Push notifications are delivered through Expo, Apple Push Notification service and Firebase Cloud Messaging, which see the push token and the alert text.

# Your choices

You can turn push off, clear saved data and reset settings in **Settings > Privacy and data**, and request deletion of your account in **Settings > Account**.

# Contact

Questions about this policy: [OPERATOR] contact address.

_Last updated ${'11 December 2026'}._`,
  },
  terms: {
    title: 'Terms of use',
    body: `# Using LEM

LEM is provided by [OPERATOR] to people authorised by their plant to monitor its energy meters. Your plant administrator controls who has access.

# Not a safety system

LEM is a monitoring tool. **Do not rely on it for electrical safety, protection or emergency response.** Alerts can be delayed or missed when meters, gateways, networks or phones are offline. Follow your site's safety procedures and protection systems.

# Accuracy

Readings come from meters and gateways and are shown as received. Values may be delayed, estimated or incomplete. Demo mode shows simulated data that is not from any real plant.

# Your account

Keep your sign-in details to yourself. If a phone is lost, use **Sign out on all devices** in Settings > Account and tell your administrator.

# Acceptable use

Do not try to access data you are not authorised to see, interfere with the service, or reverse engineer it beyond what the law allows.

# Changes

We may update the app and these terms. Material changes are shown in the app before they apply.

_Last updated ${'11 December 2026'}._`,
  },
};
