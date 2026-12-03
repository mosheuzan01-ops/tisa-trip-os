// 1.3.7: "שיתוף עם חבר" shares the app LATISA (owner decision 2026-12-03). Pure functions, no DOM; tests/share-137.test.js.
// The message goes out only through the user's own copy and paste (WhatsApp or anywhere). No server, no account.
// The link is the address of the app that is open now, so it always leads to the version in use. It gives no access
// to any trip: a friend signs up, the admin approves, and the trip owner adds them in "חברי הטיול".

/** The app's own address: the folder of the page, without the screen (#/...), a query or a file name. */
export function inviteUrl(href) {
  const u = new URL('./', href);
  u.search = '';
  u.hash = '';
  return u.href;
}

/** The invite: a short why, the link alone on its own line (WhatsApp makes it a link with a preview), then who approves. */
export const inviteText = ({ t, url }) => [t('invite.text'), url, '', t('invite.approve')].join('\n');
