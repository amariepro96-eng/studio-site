import IdentiteClient from '../../../src/ui/client/IdentiteClient.jsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Votre logo', robots: { index: false, follow: false } };

export default async function IdentitePage({ params }) {
  const { id } = await params;
  return <IdentiteClient id={id} />;
}
