import NeighborHomePage from './NeighborHomePage';

// Postcard QR codes point here as /home?t=<token>. Unlike /home/<token>, this path
// exists in the static export, so it works on the static host with no rewrite rule.
export const metadata = {
  title: 'Your home, redesigned',
  description: 'See exterior design ideas for your home and request a free design consult.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function NeighborHomeQueryRoute() {
  return <NeighborHomePage />;
}
