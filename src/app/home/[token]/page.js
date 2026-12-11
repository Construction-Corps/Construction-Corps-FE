import NeighborHomePage from '../NeighborHomePage';
import { PLACEHOLDER_TOKEN } from '../neighborMailConfig';

// The app is a static export (next.config.mjs: output 'export'), so this route is
// built once as /home/_ and the real token is read from the address bar on the client.
// The host must rewrite /home/* to that file (see PR notes).
export function generateStaticParams() {
  return [{ token: PLACEHOLDER_TOKEN }];
}

export const metadata = {
  title: 'Your home, redesigned',
  description: 'See exterior design ideas for your home and request a free design consult.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function NeighborHomeRoute() {
  return <NeighborHomePage />;
}
