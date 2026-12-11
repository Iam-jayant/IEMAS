/** Help > Frequently asked questions. Plain answers, no marketing. */
export const FAQ: { q: string; a: string }[] = [
  {
    q: 'Why does a meter say “Silent”?',
    a: 'LEM has not received a reading from that meter for more than 5 minutes. Usually the ESP32 gateway lost Wi-Fi or power. The last values stay visible so you can see what it was doing before it went quiet.',
  },
  {
    q: 'What is power factor and why does it matter?',
    a: 'Power factor (PF) shows how much of the current drawn does useful work. Below about 0.90 the utility may charge a reactive power penalty and cables run hotter. Welding and motor loads usually pull it down; capacitor banks bring it back up.',
  },
  {
    q: 'What is the difference between acknowledge and dismiss?',
    a: 'Acknowledge says “I am handling this”: the alert stays open and others can see it is owned. Dismiss closes it and moves it to History.',
  },
  {
    q: 'Who decides the alert limits?',
    a: 'Each meter has a high power limit (kW) and a minimum power factor. Anyone with access can change them on the meter screen under Alert thresholds. Changes apply to the whole plant.',
  },
  {
    q: 'I am not getting notifications',
    a: 'Check Settings > Notifications: push must be on, the alert type switched on, and you may be inside quiet hours (only critical alerts break through). Then check your phone settings allow notifications for LEM.',
  },
  {
    q: 'Can I use LEM without signal?',
    a: 'Yes. Everything you opened in the last 24 hours stays readable. A line at the top says you are offline. Acknowledging alerts needs a connection.',
  },
  {
    q: 'What is the demo plant?',
    a: 'A simulator that runs on your phone with six meters, one of them offline, so you can try the app without access to a real plant. Nothing in demo mode is sent anywhere.',
  },
];
